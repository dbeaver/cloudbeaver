/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { sessionReadinessRevision, type SessionDataResource } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import type { AdminObjectGrantInfoFragment, AdminPermissionInfoFragment } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetPermissionsListGraphQLGroup } from '@cloudbeaver/core-sdk/effect/root';
import { Cause, Effect, Option } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

export type PermissionInfo = AdminPermissionInfoFragment;
export type AdminObjectGrantInfo = AdminObjectGrantInfoFragment;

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
        sessionRevision: get(server.revision),
        readinessRevision: get(sessionReadinessRevision),
      }
    : null;
}).pipe(Atom.keepAlive);

type Binding = NonNullable<Atom.Type<typeof binding>>;

interface Request {
  readonly owner: Binding;
  readonly session: EffectSession;
  readonly locale: string;
  readonly readiness: Pick<SessionDataResource, 'load'>;
  readonly isExpired: () => boolean;
  readonly retry: boolean;
}

const demand = Atom.make<Request | null>(null).pipe(Atom.keepAlive);
const empty: readonly PermissionInfo[] = [];

function requestPermissionCatalog({ owner, session, locale, readiness, isExpired, retry }: Request) {
  const current = () => session.active && !isExpired() && session.registry.get(binding) === owner;
  const enter = () => {
    if (!current()) {
      throw new Error('The permission catalog read was superseded');
    }
  };

  return session.run(
    Effect.gen(function* loadPermissionCatalog() {
      if (!current()) {
        return yield* Effect.interrupt;
      }

      const configurationResult = yield* Atom.get(owner.configuration.query);
      yield* retry && configurationResult._tag === 'Failure' ? owner.configuration.refreshSnapshot : owner.configuration.readSnapshot;

      if (!current()) {
        return yield* Effect.interrupt;
      }

      const sessionResult = yield* Atom.get(owner.server.query);
      yield* retry && sessionResult._tag === 'Failure' ? owner.server.refreshSnapshot(locale) : owner.server.readSnapshot(locale);

      if (!current()) {
        return yield* Effect.interrupt;
      }

      yield* Effect.tryPromise({ try: () => readiness.load(), catch: cause => cause });

      if (!current()) {
        return yield* Effect.interrupt;
      }

      const { permissions } = yield* GraphQLClient.make(GetPermissionsListGraphQLGroup).pipe(
        Effect.flatMap(client => client.getPermissionsList()),
        Effect.provideService(GraphQLRequestAdmission, { enter }),
        Effect.provide(owner.transport.protocolLayer),
      );

      if (!current()) {
        return yield* Effect.interrupt;
      }

      return {
        owner,
        permissions: permissions.map(({ id, label, description, category }): PermissionInfo => ({
          id,
          label: label ?? undefined,
          description: description ?? undefined,
          category: category ?? undefined,
        })),
      };
    }),
  );
}

const query = Atom.make(get => {
  const request = get(demand);

  return request ? requestPermissionCatalog(request) : Effect.succeed(null);
}).pipe(Atom.keepAlive);

export const permissionCatalogSnapshot = Atom.make(get => {
  const owner = get(binding);
  const request = get(demand);
  const result = get(query);
  const value = Option.getOrNull(AsyncResult.value(result));
  const current = owner !== null && request?.owner === owner;
  const failure = current && result._tag === 'Failure' && !result.waiting && !Cause.hasInterruptsOnly(result.cause) ? result.cause : null;

  return {
    permissions: owner && value?.owner.server === owner.server && value.owner.transport === owner.transport ? value.permissions : empty,
    needsRead: owner !== null && !current,
    failure,
  };
});

export function readPermissionCatalog(
  session: EffectSession,
  locale: string,
  readiness: Request['readiness'],
  isExpired: () => boolean,
  retryOf?: Cause.Cause<unknown>,
): void {
  const { registry } = session;
  const owner = session.active && !isExpired() ? registry.get(binding) : null;

  if (!owner) {
    return;
  }

  const snapshot = registry.get(permissionCatalogSnapshot);

  if (retryOf === undefined ? snapshot.needsRead : snapshot.failure === retryOf) {
    registry.set(demand, { owner, session, locale, readiness, isExpired, retry: retryOf !== undefined });
    registry.get(query);
  }
}
