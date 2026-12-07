/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SessionResource } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { ConditionType, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { deleteUserMetaParameter, getUserProfileProperties, setUserMetaParameter } from '@cloudbeaver/core-sdk/effect/authentication';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Effect, Semaphore } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

import type { UserInfoResource } from '../../UserInfoResource.js';
import type { IUserMetaParameterOptions, UserMetaParameter } from '../../UserMetaParametersResource.js';
import { activeUserRecord, activeUserSnapshot } from './activeUserState.js';

const client = GraphQLClient.make(GraphQLGroup.make(getUserProfileProperties, setUserMetaParameter, deleteUserMetaParameter));
const activeUserRevision = Atom.map(activeUserRecord, record => record.revision);
const binding = Atom.make(get => {
  const configuration = get(serverConfigurationState);
  const server = get(serverSessionState);
  const transport = get(sessionGraphQLTransport);

  return configuration && server && transport
    ? {
        configuration,
        server,
        transport,
        configurationRevision: get(configuration.revision),
        revision: get(server.revision),
        userRevision: get(activeUserRevision),
      }
    : null;
}).pipe(Atom.keepAlive);

type Binding = NonNullable<Atom.Type<typeof binding>>;
type Parameters = readonly UserMetaParameter[];

interface Prerequisites {
  readonly sessionResource: Pick<SessionResource, 'load'>;
  readonly userInfoResource: Pick<UserInfoResource, 'load' | 'captureSessionAdmission'>;
  readonly isExpired: () => boolean;
  readonly locale: () => string;
}

interface DescriptorRecord {
  readonly owner: Binding;
  readonly userId: string | null | undefined;
  readonly parameters: Parameters;
  readonly loaded: boolean;
  readonly failure: Error | null;
  readonly pending: Promise<void> | null;
}

const record = Atom.make<DescriptorRecord | null>(null).pipe(Atom.keepAlive);
const lane = Atom.make(() => Semaphore.makeUnsafe(1)).pipe(Atom.keepAlive);
const unconfirmedWrites = Atom.make(() => new Set<string>()).pipe(Atom.keepAlive);
const empty: Parameters = [];

function userIdentity({ fresh, user }: Atom.Type<typeof activeUserSnapshot>): string | null | undefined {
  if (!fresh) {
    return undefined;
  }

  return user?.isAnonymous === false ? user.userId : null;
}

export const userMetaParametersSnapshot = Atom.make(get => {
  const owner = get(binding);
  const userId = userIdentity(get(activeUserSnapshot));
  const entry = get(record);
  const current = owner !== null && entry?.owner === owner;
  const visible = userId != null && current && entry.userId === userId;
  const loaded = visible && entry.loaded;
  const pending = current ? entry.pending : null;
  const failure = current && entry.userId === userId ? entry.failure : null;

  return {
    parameters: visible ? entry.parameters : empty,
    loaded,
    pending,
    failure,
    needsRead: owner !== null && userId !== null && !pending && !failure && !loaded,
  };
});

class UserMetaParametersSuperseded extends Error {}

function capture(session: EffectSession, owner: Binding, prerequisites: Prerequisites) {
  const { registry } = session;
  const admitted = prerequisites.userInfoResource.captureSessionAdmission();
  const identity = () => userIdentity(registry.get(activeUserSnapshot));
  const original = identity();
  const current = () => session.active && !prerequisites.isExpired() && admitted() && registry.get(binding) === owner;
  const assertCurrent = () => {
    if (!current()) {
      throw new UserMetaParametersSuperseded('The user metadata descriptor request was superseded');
    }
  };

  return {
    current,
    identity,
    async prepare(retry: boolean) {
      assertCurrent();

      if (retry) {
        await Effect.runPromise(
          session.run(
            Effect.gen(function* retrySessionPrerequisites() {
              if ((yield* Atom.get(owner.configuration.query))._tag === 'Failure') {
                yield* owner.configuration.refreshSnapshot;
              }

              yield* Effect.sync(assertCurrent);

              if ((yield* Atom.get(owner.server.query))._tag === 'Failure') {
                yield* owner.server.refreshSnapshot(prerequisites.locale());
              }
            }),
          ),
        );

        assertCurrent();
      }

      await prerequisites.sessionResource.load();
      assertCurrent();
      const user = await prerequisites.userInfoResource.load(retry && registry.get(activeUserSnapshot).failed);
      assertCurrent();

      const userId = identity();
      const accepted = user?.isAnonymous === false ? user.userId : null;

      if (userId !== accepted || (original !== undefined && original !== userId)) {
        throw new UserMetaParametersSuperseded('The active user changed during the metadata descriptor request');
      }

      return accepted;
    },
    run<A, E>(
      userId: string,
      operation: (api: Effect.Success<typeof client>) => Effect.Effect<A, E>,
      publish: (data: A) => void,
      acknowledge?: (data: A) => void,
    ) {
      const isCurrent = () => current() && identity() === userId;
      const enter = () => {
        assertCurrent();

        if (identity() !== userId) {
          throw new UserMetaParametersSuperseded('The active user changed during the metadata descriptor request');
        }
      };

      const request = <B, F>(call: (api: Effect.Success<typeof client>) => Effect.Effect<B, F>, dispatch = enter) =>
        Effect.flatMap(client, call).pipe(
          Effect.provideService(GraphQLRequestAdmission, { enter: dispatch }),
          Effect.provide(owner.transport.protocolLayer),
        );

      const unconfirmed = registry.get(unconfirmedWrites);

      return Effect.runPromise(
        session.run(
          registry.get(lane).withPermit(
            Effect.gen(function* runUserMetaParametersRequest() {
              yield* Effect.sync(enter);

              if (!acknowledge) {
                const data = yield* request(operation);
                yield* Effect.sync(() => {
                  enter();
                  publish(data);
                  unconfirmed.delete(userId);
                });

                return data;
              }

              if (unconfirmed.has(userId)) {
                const { properties } = yield* request(api => api.getUserProfileProperties());
                yield* Effect.sync(() => {
                  enter();
                  registry.set(record, {
                    owner,
                    userId,
                    parameters: properties.map(toUserMetaParameter),
                    loaded: true,
                    pending: null,
                    failure: null,
                  });

                  unconfirmed.delete(userId);
                });

                return yield* Effect.fail(
                  new Error('The previous metadata descriptor change was not confirmed. The descriptors have been refreshed.'),
                );
              }

              let entered = false;
              let acknowledged = false;

              return yield* Effect.gen(function* writeUserDescriptor() {
                const data = yield* request(operation, () => {
                  enter();
                  entered = true;
                });

                yield* Effect.try(() => {
                  acknowledged = true;
                  acknowledge(data);

                  if (isCurrent()) {
                    publish(data);
                  }
                });

                return data;
              }).pipe(
                Effect.ensuring(
                  Effect.sync(() => {
                    if (entered && !acknowledged && session.active) {
                      unconfirmed.add(userId);
                      registry.update(record, entry =>
                        entry?.owner === owner && entry.userId === userId ? { ...entry, loaded: false, failure: null } : entry,
                      );
                    }
                  }),
                ),
              );
            }),
          ),
        ),
      );
    },
  };
}

export function loadUserMetaParameters(session: EffectSession, prerequisites: Prerequisites, retryOf?: Error): Promise<void> {
  const { registry } = session;
  const owner = session.active && !prerequisites.isExpired() ? registry.get(binding) : null;

  if (!owner) {
    return Promise.resolve();
  }

  const snapshot = registry.get(userMetaParametersSnapshot);

  if (snapshot.pending) {
    return snapshot.pending;
  }

  if (retryOf === undefined ? !snapshot.needsRead : snapshot.failure !== retryOf) {
    return Promise.resolve();
  }

  const scope = capture(session, owner, prerequisites);
  const pending: Promise<void> = Promise.resolve().then(async () => {
    try {
      const userId = await scope.prepare(retryOf !== undefined);

      if (userId !== null) {
        await scope.run(
          userId,
          api => api.getUserProfileProperties(),
          ({ properties }) => {
            registry.set(record, { owner, userId, parameters: properties.map(toUserMetaParameter), loaded: true, pending: null, failure: null });
          },
        );
      }
    } catch (cause) {
      if (scope.current() && !(cause instanceof UserMetaParametersSuperseded)) {
        const failure = cause instanceof Error ? cause : new Error(String(cause), { cause });
        registry.update(record, entry => (entry?.pending === pending ? { ...entry, userId: scope.identity(), failure } : entry));
      }
    } finally {
      if (session.active) {
        registry.update(record, entry => (entry?.pending === pending ? { ...entry, pending: null } : entry));
      }
    }
  });

  registry.set(record, { owner, userId: scope.identity(), parameters: snapshot.parameters, loaded: false, failure: null, pending });

  return pending;
}

export function readUserMetaParameters(
  session: EffectSession | null,
  snapshot: Atom.Type<typeof userMetaParametersSnapshot>,
  active: boolean,
  prerequisites: Prerequisites,
): Parameters {
  if (!session?.active || prerequisites.isExpired()) {
    return empty;
  }

  if (active && !snapshot.loaded) {
    const { failure, pending, needsRead } = snapshot;

    if (failure) {
      throw new LoadingError(
        () => {
          void loadUserMetaParameters(session, prerequisites, failure);
        },
        undefined,
        { cause: failure },
      );
    }

    if (pending || needsRead) {
      throw pending ?? Promise.resolve().then(() => loadUserMetaParameters(session, prerequisites));
    }
  }

  return snapshot.parameters;
}

async function writeUserMetaParameters<A, E>(
  session: EffectSession | undefined,
  prerequisites: Prerequisites,
  operation: (api: Effect.Success<typeof client>) => Effect.Effect<A, E>,
  update: (parameters: Parameters, reply: A) => Parameters,
  acknowledge: (reply: A) => void,
): Promise<A> {
  const owner = session?.active && !prerequisites.isExpired() ? session.registry.get(binding) : null;

  if (!session || !owner) {
    throw new UserMetaParametersSuperseded('The user metadata descriptor session is unavailable');
  }

  const scope = capture(session, owner, prerequisites);
  const userId = await scope.prepare(false);

  if (userId === null) {
    throw new Error('There is no active user for the metadata descriptor change');
  }

  return scope.run(
    userId,
    operation,
    reply => {
      const { registry } = session;
      const entry = registry.get(record);
      const current = entry?.owner === owner ? entry : null;
      const visible = current?.userId === userId ? current : null;
      registry.set(record, {
        owner,
        userId,
        parameters: update(visible?.parameters ?? empty, reply),
        loaded: visible?.loaded ?? false,
        failure: visible?.failure ?? null,
        pending: current?.pending ?? null,
      });
    },
    acknowledge,
  );
}

export async function addUserMetaParameter(
  session: EffectSession | undefined,
  prerequisites: Prerequisites,
  options: IUserMetaParameterOptions,
): Promise<UserMetaParameter> {
  const input = { ...options };
  const parameter = await writeUserMetaParameters(
    session,
    prerequisites,
    api => api.setUserMetaParameter(input).pipe(Effect.map(reply => toUserMetaParameter(reply.parameter))),
    (parameters, added) => [...parameters, added],
    () => {},
  );

  return parameter;
}

export async function deleteUserMetaParameterById(session: EffectSession | undefined, prerequisites: Prerequisites, id: string): Promise<void> {
  await writeUserMetaParameters(
    session,
    prerequisites,
    api => api.deleteUserMetaParameter({ id }),
    parameters => {
      const index = parameters.findIndex(property => property.id === id);
      return index < 0 ? parameters : parameters.filter((_, i) => i !== index);
    },
    ({ state }) => {
      if (state !== true) {
        throw new Error('The server did not delete the metadata descriptor');
      }
    },
  );
}

const propertyLengths = {
  LONG: ObjectPropertyLength.Long,
  MEDIUM: ObjectPropertyLength.Medium,
  MULTILINE: ObjectPropertyLength.Multiline,
  SHORT: ObjectPropertyLength.Short,
  TINY: ObjectPropertyLength.Tiny,
};

const conditionTypes = {
  HIDE: ConditionType.Hide,
  READ_ONLY: ConditionType.ReadOnly,
};

function toUserMetaParameter(property: getUserProfileProperties.Result['properties'][number]): UserMetaParameter {
  return {
    ...property,
    id: property.id ?? undefined,
    displayName: property.displayName ?? undefined,
    description: property.description ?? undefined,
    category: property.category ?? undefined,
    dataType: property.dataType ?? undefined,
    length: propertyLengths[property.length],
    features: [...property.features],
    validValues: property.validValues ? [...property.validValues] : undefined,
    conditions: property.conditions?.map(condition => ({ ...condition, conditionType: conditionTypes[condition.conditionType] })),
  };
}
