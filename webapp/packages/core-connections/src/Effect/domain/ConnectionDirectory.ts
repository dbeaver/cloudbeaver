/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Data, Effect, Layer } from 'effect';

import { ConnectionApi } from '../api/ConnectionApi.js';
import { ConnectionDirectoryIdentityMismatch } from './errors/ConnectionDirectoryIdentityMismatch.js';
import { ConnectionDirectoryInvalidId } from './errors/ConnectionDirectoryInvalidId.js';
import { ConnectionNotAccessible } from './errors/ConnectionNotAccessible.js';

export { ConnectionDirectoryIdentityMismatch } from './errors/ConnectionDirectoryIdentityMismatch.js';
export { ConnectionDirectoryInvalidId } from './errors/ConnectionDirectoryInvalidId.js';
export { ConnectionNotAccessible } from './errors/ConnectionNotAccessible.js';

export type ConnectionDirectoryKey = { readonly projectId: string; readonly connectionId: string };

class AmbiguousConnectionDirectoryRow extends Data.TaggedError('AmbiguousConnectionDirectoryRow')<ConnectionDirectoryKey> {}

export class ConnectionDeletionRejected extends Data.TaggedError('ConnectionDeletionRejected')<ConnectionDirectoryKey> {}

export class ConnectionDirectory extends Context.Service<ConnectionDirectory>()('cloudbeaver/ConnectionDirectory', {
  make: Effect.gen(function* makeConnectionDirectory() {
    const api = yield* ConnectionApi;
    const acknowledge = (key: ConnectionDirectoryKey) =>
      Effect.flatMap(({ connection }: Effect.Success<ReturnType<typeof api.initConnection>>) => {
        if (connection.projectId !== key.projectId || connection.id !== key.connectionId) {
          return Effect.fail(
            new ConnectionDirectoryIdentityMismatch({
              projectId: key.projectId,
              returnedProjectId: connection.projectId,
              connectionId: connection.id,
            }),
          );
        }

        return Effect.succeed(connection);
      });

    const readForProjectFresh = (projectId: string) =>
      Effect.gen(function* readProjectConnectionsFresh() {
        if (!projectId) {
          return yield* new ConnectionDirectoryInvalidId({ projectId, connectionId: null });
        }

        const { connections } = yield* api.getUserConnections({ projectId });
        const ids = new Set<string>();

        for (const connection of connections) {
          if (connection.projectId !== projectId) {
            return yield* new ConnectionDirectoryIdentityMismatch({
              projectId,
              returnedProjectId: connection.projectId,
              connectionId: connection.id,
            });
          }

          if (ids.has(connection.id)) {
            return yield* new AmbiguousConnectionDirectoryRow({ projectId, connectionId: connection.id });
          }

          ids.add(connection.id);
        }

        return connections;
      });

    return {
      search: (hosts: readonly string[]) => api.searchDatabases({ hosts }).pipe(Effect.map(response => response.databases)),
      initialize: (input: Parameters<typeof api.initConnection>[0]) => api.initConnection(input).pipe(acknowledge(input)),
      close: (key: ConnectionDirectoryKey) => api.closeConnection(key).pipe(acknowledge(key)),
      remove: (key: ConnectionDirectoryKey) =>
        api
          .deleteConnection(key)
          .pipe(Effect.flatMap(response => (response.deleteConnection ? Effect.void : Effect.fail(new ConnectionDeletionRejected(key))))),
      changePassword: (input: Parameters<typeof api.changeConnectionUserPassword>[0]) =>
        api.changeConnectionUserPassword(input).pipe(Effect.map(response => response.result)),
      createFromNode: (projectId: string, nodePath: string, name: string) =>
        Effect.gen(function* copyConnection() {
          const { connection } = yield* api.createConnectionFromNode({ projectId, nodePath, config: { name } });

          if (connection.projectId !== projectId || !connection.id) {
            return yield* new ConnectionDirectoryIdentityMismatch({
              projectId,
              returnedProjectId: connection.projectId,
              connectionId: connection.id,
            });
          }

          return connection;
        }),
      readForProjectFresh,
      listFresh: (projectIds?: readonly string[]) =>
        Effect.gen(function* listConnectionsFresh() {
          if (projectIds?.length === 0) {
            return [];
          }

          const projects = projectIds && new Set(projectIds);
          const { connections } = yield* api.getUserConnections({ projectIds: projectIds && [...projectIds] });
          const seen = new Set<string>();

          for (const connection of connections) {
            const { projectId, id: connectionId } = connection;

            if (projects && !projects.has(projectId)) {
              return yield* new ConnectionNotAccessible({ projectId, connectionId });
            }

            const identity = JSON.stringify([projectId, connectionId]);

            if (seen.has(identity)) {
              return yield* new AmbiguousConnectionDirectoryRow({ projectId, connectionId });
            }

            seen.add(identity);
          }

          return connections;
        }),
      readFresh: (key: ConnectionDirectoryKey) =>
        Effect.gen(function* readConnectionFresh() {
          const { projectId, connectionId } = key;

          if (!projectId || !connectionId) {
            return yield* new ConnectionDirectoryInvalidId({ projectId, connectionId });
          }

          const { connections } = yield* api.getUserConnections({ projectId, connectionId });
          const matches = connections.filter(connection => connection.projectId === projectId && connection.id === connectionId);

          if (matches.length > 1) {
            return yield* new AmbiguousConnectionDirectoryRow({ projectId, connectionId });
          }

          return matches[0] ?? (yield* new ConnectionNotAccessible({ projectId, connectionId }));
        }),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
