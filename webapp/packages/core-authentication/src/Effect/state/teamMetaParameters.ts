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
import { GetTeamMetaParametersGraphQLGroup } from '@cloudbeaver/core-sdk/effect/authentication';
import { Cause, Effect, Option } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { AsyncResult, Atom, AtomRegistry } from 'effect/reactivity';

import type { TeamMetaParameter } from '../../TeamMetaParameter.js';

const binding = Atom.make(get => {
  const configuration = get(serverConfigurationState);
  const server = get(serverSessionState);
  const transport = get(sessionGraphQLTransport);

  return configuration && server && transport
    ? { configuration, server, transport, configurationRevision: get(configuration.revision), revision: get(server.revision) }
    : null;
}).pipe(Atom.keepAlive);

type Binding = NonNullable<Atom.Type<typeof binding>>;

interface Request {
  readonly owner: Binding;
  readonly session: EffectSession;
  readonly prerequisite: Pick<SessionResource, 'load'>;
  readonly isExpired: () => boolean;
  readonly locale: string;
  readonly retry: boolean;
}

const demand = Atom.make<Request | null>(null).pipe(Atom.keepAlive);
const empty: readonly TeamMetaParameter[] = [];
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

function requestTeamMetaParameters({ owner, session, prerequisite, isExpired, locale, retry }: Request) {
  const current = () => session.active && !isExpired() && session.registry.get(binding) === owner;
  const enter = () => {
    if (!current()) {
      throw new Error('The team metadata descriptor read was superseded');
    }
  };

  return session.run(
    Effect.gen(function* loadTeamMetaParameters() {
      if (!current()) {
        return yield* Effect.interrupt;
      }

      if (retry) {
        if ((yield* Atom.get(owner.configuration.query))._tag === 'Failure') {
          yield* owner.configuration.refreshSnapshot;
        }

        if (!current()) {
          return yield* Effect.interrupt;
        }

        if ((yield* Atom.get(owner.server.query))._tag === 'Failure') {
          yield* owner.server.refreshSnapshot(locale);
        }

        if (!current()) {
          return yield* Effect.interrupt;
        }
      }

      yield* Effect.tryPromise({ try: () => prerequisite.load(), catch: cause => cause });

      if (!current()) {
        return yield* Effect.interrupt;
      }

      const response = yield* GraphQLClient.make(GetTeamMetaParametersGraphQLGroup).pipe(
        Effect.flatMap(client => client.getTeamMetaParameters()),
        Effect.provideService(GraphQLRequestAdmission, { enter }),
        Effect.provide(owner.transport.protocolLayer),
      );

      if (!current()) {
        return yield* Effect.interrupt;
      }

      return {
        owner,
        parameters: response.parameters.map((property): TeamMetaParameter => ({
          ...property,
          length: propertyLengths[property.length],
          features: [...property.features],
          validValues: property.validValues && [...property.validValues],
          conditions: property.conditions?.map(condition => ({ ...condition, conditionType: conditionTypes[condition.conditionType] })) ?? null,
        })),
      };
    }),
  );
}

const query = Atom.make(get => {
  const request = get(demand);

  return request ? requestTeamMetaParameters(request) : Effect.succeed(null);
}).pipe(Atom.keepAlive);

export const teamMetaParametersSnapshot = Atom.make(get => {
  const owner = get(binding);
  const request = get(demand);
  const result = get(query);
  const value = Option.getOrNull(AsyncResult.value(result));
  const visible = owner !== null && value?.owner.server === owner.server && value.owner.transport === owner.transport;
  const current = owner !== null && request?.owner === owner;
  const failure = current && result._tag === 'Failure' && !result.waiting && !Cause.hasInterruptsOnly(result.cause) ? result.cause : null;

  return {
    parameters: visible ? value.parameters : empty,
    loaded: visible,
    needsRead: owner !== null && !current,
    waiting: current && result.waiting,
    failure,
  };
});

export async function readTeamMetaParameters(
  session: EffectSession,
  prerequisite: Request['prerequisite'],
  isExpired: Request['isExpired'],
  locale: string,
  retryOf?: Cause.Cause<unknown>,
): Promise<void> {
  const { registry } = session;
  const owner = session.active && !isExpired() ? registry.get(binding) : null;

  if (!owner) {
    return;
  }

  const snapshot = registry.get(teamMetaParametersSnapshot);

  if (retryOf === undefined ? snapshot.needsRead : snapshot.failure === retryOf) {
    registry.set(demand, { owner, session, prerequisite, isExpired, locale, retry: retryOf !== undefined });
  } else if (!snapshot.waiting || retryOf !== undefined) {
    return;
  }

  await Effect.runPromise(AtomRegistry.getResult(registry, query, { suspendOnWaiting: true }));
}
