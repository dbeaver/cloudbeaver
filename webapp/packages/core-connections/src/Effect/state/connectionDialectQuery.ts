/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { SqlDialectInfo } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { querySqlDialectInfo } from '@cloudbeaver/core-sdk/effect/sql';
import { isNotNullDefined } from '@dbeaver/js-helpers';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { connectionReadContinuity, isConnectionReadBlocked } from './ConnectionReadContinuity.js';
import { connectionMetadataRevision, connectionReadEpoch, connectionReadStatusSnapshot } from './ConnectionReadStatuses.js';
import { connectionDeleted, connectionRowSnapshot, connectionRowIdentity } from './ConnectionRows.js';
import { captureInventoryContinuity, readConnectionInventory } from './connectionInventory.js';

export type ConnectionDialect = SqlDialectInfo;
type DialectResult = AsyncResult.AsyncResult<ConnectionDialect | undefined, unknown>;
type DialectQuery = Atom.Atom<DialectResult>;

const missing = AsyncResult.success<ConnectionDialect | undefined>(undefined);
const empty: DialectQuery = Atom.make(missing);
const dialectClient = GraphQLClient.make(GraphQLGroup.make(querySqlDialectInfo));
const queries = new WeakMap<EffectSession, (key: string) => DialectQuery>();

export function connectionDialectQuery(session: EffectSession | null, key: IConnectionInfoParams | null | undefined): DialectQuery {
  if (!session?.active || !key) {
    return empty;
  }

  let byKey = queries.get(session);

  if (!byKey) {
    byKey = Atom.family((serialized: string) => createQuery(session, JSON.parse(serialized) as IConnectionInfoParams));
    queries.set(session, byKey);
  }

  return byKey(JSON.stringify({ projectId: key.projectId, connectionId: key.connectionId }));
}

function createQuery(session: EffectSession, key: IConnectionInfoParams): DialectQuery {
  const id = connectionRowIdentity(key);
  const row = () => session.registry.get(connectionRowSnapshot(id));
  const identity = Atom.map(connectionRowSnapshot(id), value => JSON.stringify([value?.connected, value?.driverId]));
  const revision = Atom.make(get => {
    get(connectionReadEpoch);
    get(connectionMetadataRevision(id));
    get(identity);

    return { deleted: get(connectionDeleted(id)) };
  });

  const awaitingConsent = Atom.make(get => get(connectionReadStatusSnapshot(connectionRowIdentity(key)))?.awaitingConsent === true);
  const read = Atom.make(get => {
    const version = get(revision);
    const continuity = get(connectionReadContinuity);
    const blocked = get(awaitingConsent);
    const fence = captureInventoryContinuity(session);

    return session.run(
      Effect.gen(function* readDialect() {
        yield* Effect.yieldNow;

        if (continuity.interrupted || blocked || !fence.current()) {
          return yield* Effect.never;
        }

        const isCurrent = () => session.active && session.registry.get(revision) === version;
        const assertCurrent = () => {
          fence.enter();

          if (!isCurrent() || !row()?.connected) {
            throw new Error('The SQL dialect connection is no longer active');
          }
        };

        yield* readConnectionInventory(session, { kind: 'exact', keys: [key] });
        yield* Effect.try({ try: fence.enter, catch: cause => cause });

        if (!isCurrent() || !row()?.connected) {
          return { version, dialect: undefined };
        }

        const transport = yield* Atom.get(sessionGraphQLTransport);

        if (!transport) {
          return yield* Effect.fail(new Error('The SQL dialect session has no GraphQL transport'));
        }

        const { dialect } = yield* dialectClient.pipe(
          Effect.flatMap(client => client.querySqlDialectInfo({ connectionId: key.connectionId })),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent }),
        );

        yield* Effect.try(assertCurrent);

        if (!dialect) {
          return yield* Effect.fail(new Error('Dialect not found'));
        }

        return { version, dialect: toConnectionDialect(dialect) };
      }).pipe(
        Effect.catchIf(
          cause => !fence.current() || isConnectionReadBlocked(cause),
          () => Effect.never,
        ),
      ),
    );
  });

  return Atom.readable(
    get => {
      if (!session.active || get.registry !== session.registry) {
        return missing;
      }

      const version = get(revision);

      if (version.deleted) {
        return missing;
      }

      const result = get(read);

      if (result._tag === 'Success' && result.value.version !== version) {
        return AsyncResult.initial(true);
      }

      return AsyncResult.map(result, ({ dialect, version: acceptedVersion }) => (version === acceptedVersion ? dialect : undefined));
    },
    refresh => refresh(read),
  );
}

function toConnectionDialect(dialect: NonNullable<querySqlDialectInfo.Result['dialect']>): ConnectionDialect {
  return {
    ...dialect,
    catalogSeparator: dialect.catalogSeparator ?? undefined,
    structSeparator: dialect.structSeparator ?? undefined,
    scriptDelimiter: dialect.scriptDelimiter ?? undefined,
    dataTypes: dialect.dataTypes.filter(isNotNullDefined),
    functions: dialect.functions.filter(isNotNullDefined),
    reservedWords: dialect.reservedWords.filter(isNotNullDefined),
    quoteStrings: presentDelimiters(dialect.quoteStrings),
    singleLineComments: dialect.singleLineComments.filter(isNotNullDefined),
    multiLineComments: presentDelimiters(dialect.multiLineComments),
  };
}

function presentDelimiters(entries: readonly (readonly (string | null)[] | null)[]): string[][] {
  return entries.flatMap(entry => (entry?.every(isNotNullDefined) ? [entry.slice()] : []));
}
