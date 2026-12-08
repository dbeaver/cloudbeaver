/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EAdminPermission } from '@cloudbeaver/core-root';
import type { EffectSessionWork } from '@cloudbeaver/core-root/Effect/lifecycle/createScopedWork.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import { type IObjectPropertyInfo, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetSystemInfoGraphQLGroup } from '@cloudbeaver/core-sdk/effect/root';
import { Cause, Data, Effect, Exit, Option } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { AsyncResult, Atom, AtomRegistry } from 'effect/reactivity';

const synchronizationRequired = Atom.make(get => {
  const server = get(serverSessionState);

  return server ? get(server.permissions.snapshot).synchronizationRequired : false;
});

const binding = Atom.make(get => {
  const server = get(serverSessionState);
  const transport = get(sessionGraphQLTransport);

  return server && transport && !get(synchronizationRequired)
    ? { server, transport, sessionRevision: get(server.revision), permissionRevision: get(server.permissions.revision) }
    : null;
}).pipe(Atom.setLazy(false), Atom.keepAlive);

type Binding = NonNullable<Atom.Type<typeof binding>>;
type Permissions = Atom.Type<Binding['server']['permissions']['snapshot']>;

class SystemInformationFailure extends Data.TaggedError('SystemInformationFailure')<{
  readonly permissionResult: Permissions['result'];
  readonly cause: Cause.Cause<unknown>;
}> {}

export type SystemInformationReadAccess = {
  readonly canLoad: () => boolean;
  readonly runRead?: EffectSessionWork;
};

interface Request {
  readonly owner: Binding;
  readonly session: EffectSession;
  readonly access: SystemInformationReadAccess;
  readonly retry: boolean;
}

const demand = Atom.make<Request | null>(null).pipe(Atom.keepAlive);
const propertyLengths = {
  LONG: ObjectPropertyLength.Long,
  MEDIUM: ObjectPropertyLength.Medium,
  MULTILINE: ObjectPropertyLength.Multiline,
  SHORT: ObjectPropertyLength.Short,
  TINY: ObjectPropertyLength.Tiny,
};

function admitted(permissions: Permissions): boolean {
  return !permissions.outdated && !permissions.synchronizationRequired && permissions.grants.includes(EAdminPermission.admin);
}

function canRead(permissions: Permissions): boolean {
  return !permissions.synchronizationRequired && (permissions.outdated || admitted(permissions));
}

function requestSystemInformation({ owner, session, access, retry }: Request) {
  const { registry } = session;
  const permissions = owner.server.permissions;
  const current = () => session.active && access.canLoad() && registry.get(binding) === owner;
  const isAdmitted = (expected: Permissions['result']) => {
    if (!current()) {
      return false;
    }

    const snapshot = registry.get(permissions.snapshot);

    return snapshot.result === expected && admitted(snapshot);
  };

  const read = session
    .run(
      Effect.gen(function* loadSystemInformation() {
        if (!current()) {
          return null;
        }

        const initial = registry.get(permissions.snapshot);

        if (!canRead(initial)) {
          return null;
        }

        const prerequisite = yield* Effect.exit(retry && initial.result._tag === 'Failure' ? permissions.refreshSnapshot : permissions.readSnapshot);

        if (!current()) {
          return null;
        }

        const { result: permissionResult } = registry.get(permissions.snapshot);

        if (Exit.isFailure(prerequisite)) {
          if (permissionResult._tag === 'Failure' && permissionResult.cause === prerequisite.cause) {
            return yield* new SystemInformationFailure({ permissionResult, cause: prerequisite.cause });
          }

          return null;
        }

        if (!isAdmitted(permissionResult)) {
          return null;
        }

        const enter = () => {
          if (!isAdmitted(permissionResult)) {
            throw new Error('System information admission changed');
          }
        };

        const response = yield* Effect.exit(
          GraphQLClient.make(GetSystemInfoGraphQLGroup).pipe(
            Effect.flatMap(client => client.getSystemInfo()),
            Effect.provideService(GraphQLRequestAdmission, { enter }),
            Effect.provide(owner.transport.protocolLayer),
          ),
        );

        return { response, permissionResult };
      }),
    )
    .pipe(
      Effect.flatMap(completion => {
        if (!completion || !isAdmitted(completion.permissionResult)) {
          return Effect.succeed(null);
        }

        const { response, permissionResult } = completion;

        if (Exit.isFailure(response)) {
          return Effect.fail(new SystemInformationFailure({ permissionResult, cause: response.cause }));
        }

        return Effect.succeed({
          owner,
          properties: response.value.info.map((property): IObjectPropertyInfo => ({
            ...property,
            length: propertyLengths[property.length],
            features: [...property.features],
          })),
          permissionResult,
        });
      }),
    );

  return access.runRead ? access.runRead(read) : read;
}

const query = Atom.make(get => {
  const request = get(demand);

  return request ? requestSystemInformation(request) : Effect.succeed(null);
}).pipe(Atom.keepAlive);

const empty: IObjectPropertyInfo[] = [];

export const systemInformationSnapshot = Atom.make(get => {
  const owner = get(binding);
  const request = get(demand);
  const result = get(query);
  const permissions = owner ? get(owner.server.permissions.snapshot) : null;
  const value = Option.getOrNull(AsyncResult.value(result));
  const visible =
    value !== null && permissions !== null && admitted(permissions) && value.owner === owner && value.permissionResult === permissions.result;

  const allowed = permissions !== null && canRead(permissions);
  const current = owner !== null && request?.owner === owner;
  const failure =
    allowed && current && result._tag === 'Failure' && !result.waiting
      ? Option.match(Cause.findErrorOption(result.cause), {
          onNone: () => (Cause.hasInterruptsOnly(result.cause) ? null : result.cause),
          onSome: error => (error.permissionResult === permissions.result ? error.cause : null),
        })
      : null;

  const needsRead = allowed && (!current || (!result.waiting && failure === null && !visible));

  return {
    properties: visible ? value.properties : empty,
    loaded: visible,
    needsRead,
    waiting: allowed && current && result.waiting,
    failure,
  };
});

export async function readSystemInformation(session: EffectSession, access: SystemInformationReadAccess, retry = false): Promise<void> {
  const { registry } = session;
  const owner = session.active && access.canLoad() ? registry.get(binding) : null;

  if (!owner || !canRead(registry.get(owner.server.permissions.snapshot))) {
    return;
  }

  const snapshot = registry.get(systemInformationSnapshot);

  if (!snapshot.waiting && (snapshot.needsRead || (retry && snapshot.failure))) {
    registry.set(demand, { owner, session, access, retry });
  } else if (!snapshot.waiting) {
    return;
  }

  await Effect.runPromise(AtomRegistry.getResult(registry, query, { suspendOnWaiting: true }));
}
