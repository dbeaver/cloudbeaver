/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { SqlDialectInfo } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { querySqlDialectInfo } from '@cloudbeaver/core-sdk/effect/sql';
import { isNotNullDefined } from '@dbeaver/js-helpers';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type ConnectionInfoResource, isConnectionInfoParamEqual } from '../../ConnectionInfoResource.js';
import { connectionReadContinuity, isConnectionReadBlocked } from './ConnectionReadContinuity.js';
import { connectionReadStatusSnapshot } from './ConnectionReadStatuses.js';
import { connectionRowIdentity } from './ConnectionRows.js';

export type ConnectionDialect = SqlDialectInfo;
export type ConnectionDialectReader = Pick<
  ConnectionInfoResource,
  'captureReadContinuity' | 'get' | 'load' | 'onDataOutdated' | 'onItemUpdate' | 'onItemDelete'
>;

type DialectResult = AsyncResult.AsyncResult<ConnectionDialect | undefined, unknown>;
type DialectQuery = Atom.Atom<DialectResult>;

const missing = AsyncResult.success<ConnectionDialect | undefined>(undefined);
const empty: DialectQuery = Atom.make(missing);
const dialectClient = GraphQLClient.make(GraphQLGroup.make(querySqlDialectInfo));
const queries = new WeakMap<EffectSession, (key: string) => DialectQuery>();

export function connectionDialectQuery(
  session: EffectSession | null,
  connections: ConnectionDialectReader,
  key: IConnectionInfoParams | null | undefined,
): DialectQuery {
  if (!session?.active || !key) {
    return empty;
  }

  let byKey = queries.get(session);

  if (!byKey) {
    byKey = Atom.family((serialized: string) => createQuery(session, connections, JSON.parse(serialized) as IConnectionInfoParams));
    queries.set(session, byKey);
  }

  return byKey(JSON.stringify({ projectId: key.projectId, connectionId: key.connectionId }));
}

function createQuery(session: EffectSession, connections: ConnectionDialectReader, key: IConnectionInfoParams): DialectQuery {
  const revision = Atom.make({ value: 0, deleted: false });
  const awaitingConsent = Atom.make(get => get(connectionReadStatusSnapshot(connectionRowIdentity(key)))?.awaitingConsent === true);
  const read = Atom.make(get => {
    const version = get(revision);
    const continuity = get(connectionReadContinuity);
    const blocked = get(awaitingConsent);
    const fence = connections.captureReadContinuity(session);

    return session.run(
      Effect.gen(function* readDialect() {
        yield* Effect.yieldNow;

        if (continuity.interrupted || blocked || !fence.current()) {
          return yield* Effect.never;
        }

        const isCurrent = () => session.active && session.registry.get(revision) === version;
        const assertCurrent = () => {
          fence.enter();

          if (!isCurrent() || !connections.get(key)?.connected) {
            throw new Error('The SQL dialect connection is no longer active');
          }
        };

        yield* Effect.tryPromise({ try: () => connections.load(key), catch: cause => cause });
        yield* Effect.try({ try: fence.enter, catch: cause => cause });

        if (!isCurrent() || !connections.get(key)?.connected) {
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

  const watch = Atom.make(get => {
    const affects = (event: ResourceKey<IConnectionInfoParams>) =>
      isResourceAlias(event) || ResourceKeyUtils.some(event, item => isConnectionInfoParamEqual(item, key));

    const advance = (deleted: boolean) => get.registry.update(revision, current => ({ value: current.value + 1, deleted }));
    const invalidate = (event: ResourceKey<IConnectionInfoParams>) => {
      if (session.active && affects(event) && !get.registry.get(revision).deleted) {
        advance(false);
      }
    };

    let accepted = connections.get(key);
    const update = (event: ResourceKey<IConnectionInfoParams>) => {
      if (!session.active || !affects(event)) {
        return;
      }

      const next = connections.get(key);
      const changed = accepted?.connected !== next?.connected || accepted?.driverId !== next?.driverId;
      accepted = next;

      if (changed || get.registry.get(revision).deleted) {
        advance(false);
      }
    };

    const remove = (event: ResourceKey<IConnectionInfoParams>) => {
      if (session.active && affects(event)) {
        accepted = undefined;
        advance(true);
      }
    };

    connections.onDataOutdated.addHandler(invalidate);
    connections.onItemUpdate.addHandler(update);
    connections.onItemDelete.addHandler(remove);
    get.addFinalizer(() => {
      connections.onDataOutdated.removeHandler(invalidate);
      connections.onItemUpdate.removeHandler(update);
      connections.onItemDelete.removeHandler(remove);
    });
  });

  return Atom.readable(
    get => {
      if (!session.active || get.registry !== session.registry) {
        return missing;
      }

      get(watch);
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
