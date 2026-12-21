/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { EAdminPermission, serverSessionState } from '@cloudbeaver/core-root';
import type { AdminConnectionSearchInfo } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import type { DatabaseConnection } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect, Layer, type Scope } from 'effect';
import { Atom, type AtomRegistry } from 'effect/reactivity';

import { ConnectionApi } from '../api/ConnectionApi.js';
import { ConnectionDirectory, type ConnectionDirectoryKey } from '../domain/ConnectionDirectory.js';
import { ConnectionReadSuperseded } from './ConnectionReadContinuity.js';

const directory = Atom.make<ConnectionDirectory['Service'] | null>(null).pipe(Atom.keepAlive);

export function initializeConnectionDirectory(
  service: ConnectionDirectory['Service'],
): Effect.Effect<void, never, Scope.Scope | AtomRegistry.AtomRegistry> {
  return Effect.acquireRelease(Atom.set(directory, service), () => Atom.set(directory, null));
}

export type ConnectionSelection =
  { readonly kind: 'exact'; readonly keys: readonly ConnectionDirectoryKey[] } | { readonly kind: 'list'; readonly projectIds?: readonly string[] };

export function withConnectionDirectory<A, E>(
  session: EffectSession,
  enter: () => void,
  operation: (service: ConnectionDirectory['Service']) => Effect.Effect<A, E>,
): Effect.Effect<A, E | Error> {
  return Effect.gen(function* connectionOperation() {
    if (!session.active) {
      return yield* Effect.fail(new Error('The connection session was retired'));
    }

    const service = session.registry.get(directory);

    if (service) {
      return yield* operation(service);
    }

    const transport = session.registry.get(sessionGraphQLTransport);

    if (!transport) {
      return yield* Effect.fail(new Error('The connection info session has no GraphQL transport'));
    }

    const standalone = ConnectionDirectory.layer.pipe(Layer.provide(ConnectionApi.layer), Layer.provide(transport.protocolLayer));

    return yield* Effect.flatMap(ConnectionDirectory, operation).pipe(Effect.provide(standalone));
  }).pipe(Effect.provideService(GraphQLRequestAdmission, { enter }));
}

export function readConnectionSelection(
  session: EffectSession,
  selection: ConnectionSelection,
  enter: () => void,
): Effect.Effect<readonly DatabaseConnection[], unknown> {
  return session.run(
    withConnectionDirectory<readonly DatabaseConnection[], unknown>(session, enter, owner =>
      selection.kind === 'list' ? owner.listFresh(selection.projectIds) : Effect.forEach(selection.keys, key => owner.readFresh(key)),
    ),
  );
}

export function searchDatabases(
  session: EffectSession,
  hosts: readonly string[],
  attached: () => boolean,
): Effect.Effect<AdminConnectionSearchInfo[], unknown> {
  const { registry } = session;
  const server = session.active && registry.get(serverSessionState);

  if (!server) {
    return Effect.fail(new ConnectionReadSuperseded());
  }

  const requested = [...hosts];
  const permission = registry.get(server.permissions.revision);
  const enter = () => {
    if (!session.active || !attached() || registry.get(serverSessionState) !== server || registry.get(server.permissions.revision) !== permission) {
      throw new ConnectionReadSuperseded();
    }

    const snapshot = registry.get(server.permissions.snapshot);

    if (snapshot.outdated || snapshot.synchronizationRequired || !snapshot.grants.includes(EAdminPermission.admin)) {
      throw new ConnectionReadSuperseded();
    }
  };

  const check = Effect.try({ try: enter, catch: cause => cause });

  return session.run(
    Effect.gen(function* search() {
      yield* check;
      const databases = yield* withConnectionDirectory(session, enter, directory => directory.search(requested));
      yield* check;

      return databases.map(database => ({ ...database, possibleDrivers: [...database.possibleDrivers] }));
    }),
  );
}
