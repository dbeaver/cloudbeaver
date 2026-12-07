/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ProjectIncarnations, sameProjectRef, type ProjectRef } from '@cloudbeaver/core-projects';
import { uuid } from '@cloudbeaver/core-utils';
import { Context, Effect, Layer } from 'effect';

import {
  sameConnectionRef,
  type ConnectionRef,
  type ConnectionRetirement,
  type DatasourceNodeLookup,
  type DatasourceNodeRef,
} from './ConnectionRef.js';
import { ConnectionIdentityInvalid, ConnectionIdentityUnavailable, DatasourceNodeConflict } from './errors/ConnectionIdentityError.js';

export type DatasourceNodeMetadata = {
  readonly projectId: string;
  readonly id: string;
  readonly nodePath: string | null;
};

function projectKey(project: ProjectRef): string {
  return JSON.stringify([project.sessionIncarnation, project.projectId, project.projectIncarnation]);
}

function connectionKey(project: ProjectRef, connectionId: string): string {
  return JSON.stringify([projectKey(project), connectionId]);
}

function nodeKey(project: ProjectRef, uri: string): string {
  return JSON.stringify([projectKey(project), uri]);
}

export class ConnectionIncarnations extends Context.Service<ConnectionIncarnations>()('cloudbeaver/ConnectionIncarnations', {
  make: Effect.gen(function* makeConnectionIncarnations() {
    const projects = yield* ProjectIncarnations;
    const connections = new Map<string, ConnectionRef>();
    const nodes = new Map<string, DatasourceNodeRef>();
    const nodeOwners = new Map<string, DatasourceNodeRef>();
    let active = true;
    let revision = 0;

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        active = false;
        revision++;
        connections.clear();
        nodes.clear();
        nodeOwners.clear();
      }),
    );

    const lookup = (project: ProjectRef, connectionId: string) =>
      active && projects.isCurrent(project) ? connections.get(connectionKey(project, connectionId)) : undefined;

    const isCurrent = (connection: ConnectionRef): boolean => {
      const current = lookup(connection.project, connection.connectionId);
      return current !== undefined && sameConnectionRef(current, connection);
    };

    const unavailable = (project: ProjectRef, connectionId: string | null, retired = false) => {
      let reason: ConnectionIdentityUnavailable['reason'] = 'NotAuthorized';

      if (!active) {
        reason = 'SessionClosed';
      } else if (project.sessionIncarnation !== projects.sessionIncarnation) {
        reason = 'ForeignSession';
      } else if (!projects.isCurrent(project)) {
        reason = 'ProjectRetired';
      } else if (retired) {
        reason = 'Retired';
      }

      return new ConnectionIdentityUnavailable({ project, connectionId, reason });
    };

    const create = (project: ProjectRef, connectionId: string): ConnectionRef => {
      const connection = Object.freeze({ project: projects.lookup(project.projectId)!, connectionId, connectionIncarnation: uuid() });
      connections.set(connectionKey(project, connectionId), connection);
      revision++;

      return connection;
    };

    const removeNode = (connection: ConnectionRef): DatasourceNodeRef | null => {
      const key = connectionKey(connection.project, connection.connectionId);
      const node = nodes.get(key);

      if (!node) {
        return null;
      }

      nodes.delete(key);
      nodeOwners.delete(nodeKey(connection.project, node.uri));
      revision++;

      return node;
    };

    const retire = (connection: ConnectionRef, reason: ConnectionRetirement['reason']): ConnectionRetirement => {
      const key = connectionKey(connection.project, connection.connectionId);
      const current = connections.get(key)!;
      const node = removeNode(current);
      connections.delete(key);
      revision++;

      return Object.freeze({ connection: current, reason, node });
    };

    return {
      sessionIncarnation: projects.sessionIncarnation,
      get revision() {
        return revision;
      },
      lookup,
      isCurrent,
      requireCurrent: (connection: ConnectionRef) =>
        Effect.suspend(() =>
          isCurrent(connection)
            ? Effect.succeed(connections.get(connectionKey(connection.project, connection.connectionId))!)
            : Effect.fail(unavailable(connection.project, connection.connectionId, true)),
        ),
      resolve: (project: ProjectRef, connectionId: string) =>
        Effect.suspend(() => {
          const connection = lookup(project, connectionId);
          return connection ? Effect.succeed(connection) : Effect.fail(unavailable(project, connectionId));
        }),
      authorize: (project: ProjectRef, connectionId: string) =>
        Effect.gen(function* authorizeConnection() {
          if (!active || !projects.isCurrent(project)) {
            return yield* Effect.fail(unavailable(project, connectionId));
          }

          if (!connectionId) {
            return yield* Effect.fail(new ConnectionIdentityInvalid({ field: 'connectionId' }));
          }

          return lookup(project, connectionId) ?? create(project, connectionId);
        }),
      retire: (connection: ConnectionRef, reason: 'Closed' | 'Revoked' | 'Removed') =>
        Effect.suspend(() => {
          if (!isCurrent(connection)) {
            return Effect.fail(unavailable(connection.project, connection.connectionId, true));
          }

          return Effect.succeed(retire(connection, reason));
        }),
      replace: (connection: ConnectionRef, reason: 'Replaced' | 'Reopened' | 'Reconnected') =>
        Effect.suspend(() => {
          if (!isCurrent(connection)) {
            return Effect.fail(unavailable(connection.project, connection.connectionId, true));
          }

          const retired = retire(connection, reason);

          return Effect.succeed(Object.freeze({ current: create(connection.project, connection.connectionId), retired }));
        }),
      retireProject: (project: ProjectRef) =>
        Effect.suspend(() => {
          if (!active || project.sessionIncarnation !== projects.sessionIncarnation) {
            return Effect.fail(unavailable(project, null));
          }

          const retired: ConnectionRetirement[] = [];

          for (const connection of connections.values()) {
            if (sameProjectRef(connection.project, project)) {
              retired.push(retire(connection, 'ProjectRetired'));
            }
          }

          return Effect.succeed(Object.freeze(retired));
        }),
      recordDatasourceNode: (connection: ConnectionRef, metadata: DatasourceNodeMetadata) =>
        Effect.gen(function* recordDatasourceNode() {
          if (!isCurrent(connection)) {
            return yield* Effect.fail(unavailable(connection.project, connection.connectionId, true));
          }

          if (metadata.projectId !== connection.project.projectId || metadata.id !== connection.connectionId) {
            return yield* Effect.fail(new ConnectionIdentityInvalid({ field: 'metadataIdentity' }));
          }

          if (metadata.nodePath !== null && !metadata.nodePath) {
            return yield* Effect.fail(new ConnectionIdentityInvalid({ field: 'nodePath' }));
          }

          const key = connectionKey(connection.project, connection.connectionId);
          const previous = nodes.get(key) ?? null;

          if (previous?.uri === metadata.nodePath) {
            return Object.freeze({ current: previous, retired: null });
          }

          if (metadata.nodePath !== null) {
            const owner = nodeOwners.get(nodeKey(connection.project, metadata.nodePath));

            if (owner && !sameConnectionRef(owner.connection, connection)) {
              return yield* Effect.fail(new DatasourceNodeConflict({ uri: metadata.nodePath, owner: owner.connection, requested: connection }));
            }
          }

          const retired = removeNode(connection);
          const current: DatasourceNodeRef | null =
            metadata.nodePath === null ? null : Object.freeze({ connection: connections.get(key)!, uri: metadata.nodePath });

          if (current) {
            nodes.set(key, current);
            nodeOwners.set(nodeKey(connection.project, current.uri), current);
            revision++;
          }

          return Object.freeze({ current, retired });
        }),
      lookupDatasourceNode: (project: ProjectRef, uri: string): DatasourceNodeLookup => {
        if (!active || !projects.isCurrent(project)) {
          return Object.freeze({ _tag: 'Unresolved', project, uri, reason: active ? 'ProjectRetired' : 'SessionClosed' });
        }

        const node = nodeOwners.get(nodeKey(project, uri));

        return node ? Object.freeze({ _tag: 'Resolved', node }) : Object.freeze({ _tag: 'Unresolved', project, uri, reason: 'UnknownNode' });
      },
      datasourceNode: (connection: ConnectionRef) =>
        isCurrent(connection) ? (nodes.get(connectionKey(connection.project, connection.connectionId)) ?? null) : null,
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
