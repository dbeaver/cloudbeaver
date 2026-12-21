/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type AdminConnectionGrantInfo, AdminSubjectType } from '@cloudbeaver/core-sdk';
import {
  addConnectionsAccess,
  deleteConnectionsAccess,
  getConnectionAccess,
  getSubjectConnectionAccess,
} from '@cloudbeaver/core-sdk/effect/connections';
import { Context, Data, Effect, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import type { ConnectionDirectoryKey } from './ConnectionDirectory.js';

export type GrantTarget =
  | { readonly kind: 'connection'; readonly key: ConnectionDirectoryKey }
  | { readonly kind: 'user' | 'team'; readonly subjectId: string; readonly projectId: string };

export type GrantChange = { readonly change: 'grant' | 'revoke'; readonly ids: readonly string[] };

export class ConnectionGrantRejected extends Data.TaggedError('ConnectionGrantRejected')<{
  readonly reason: 'Identity' | 'Unconfirmed' | 'Access' | 'Superseded';
}> {}

export class ConnectionGrantSaveFailed extends Error {
  constructor(
    readonly confirmed: readonly GrantChange[],
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : 'The connection grant edit did not finish', { cause });
  }
}

function grantRow(row: getConnectionAccess.Result['subjects'][number]): AdminConnectionGrantInfo {
  return { ...row, subjectType: row.subjectType as AdminSubjectType };
}

export function directGrantIds(target: GrantTarget, rows: readonly AdminConnectionGrantInfo[]): string[] {
  if (target.kind === 'connection') {
    return rows.map(row => row.subjectId);
  }

  return rows.filter(row => target.kind === 'team' || row.subjectType !== AdminSubjectType.Team).map(row => row.dataSourceId);
}

export class ConnectionGrants extends Context.Service<ConnectionGrants>()('cloudbeaver/ConnectionGrants', {
  make: Effect.gen(function* makeConnectionGrants() {
    const api = yield* GraphQLClient.make(
      GraphQLGroup.make(getConnectionAccess, getSubjectConnectionAccess, addConnectionsAccess, deleteConnectionsAccess),
    );

    const subjects = (key: ConnectionDirectoryKey) =>
      Effect.gen(function* readSubjects() {
        const { subjects } = yield* api.getConnectionAccess(key);

        if (subjects.some(row => row.dataSourceId !== key.connectionId)) {
          return yield* new ConnectionGrantRejected({ reason: 'Identity' });
        }

        return subjects.map(grantRow);
      });

    const read = (target: GrantTarget, touched: readonly string[]) =>
      Effect.gen(function* readGrants() {
        if (target.kind === 'connection') {
          return yield* subjects(target.key);
        }

        const { subjectId, projectId } = target;
        const { grantInfo } = yield* api.getSubjectConnectionAccess({ subjectId });
        const rows = grantInfo.map(grantRow);

        if (target.kind === 'team' || !touched.length) {
          return rows;
        }

        const pending = new Set(touched);
        const direct = new Set(directGrantIds(target, rows));
        const result: AdminConnectionGrantInfo[] = [];

        for (const row of rows) {
          const connectionId = row.dataSourceId;

          if (row.subjectType === AdminSubjectType.Team && pending.delete(connectionId) && !direct.has(connectionId)) {
            const exact = yield* subjects({ projectId, connectionId });
            const personal = exact.find(item => item.subjectType === AdminSubjectType.User && item.subjectId === subjectId);

            if (personal) {
              result.push(personal);
              continue;
            }
          }

          result.push(row);
        }

        return result;
      });

    const change = (target: GrantTarget, { change, ids }: GrantChange) =>
      Effect.gen(function* changeGrants() {
        const input =
          target.kind === 'connection'
            ? { projectId: target.key.projectId, connectionIds: [target.key.connectionId], subjects: ids }
            : { projectId: target.projectId, connectionIds: ids, subjects: [target.subjectId] };

        const accepted =
          change === 'grant'
            ? (yield* api.addConnectionsAccess(input)).addConnectionsAccess
            : (yield* api.deleteConnectionsAccess(input)).deleteConnectionsAccess;

        if (accepted !== true) {
          return yield* new ConnectionGrantRejected({ reason: 'Unconfirmed' });
        }
      });

    return { read, change };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
