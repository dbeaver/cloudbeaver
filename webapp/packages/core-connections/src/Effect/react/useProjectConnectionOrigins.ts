/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense } from '@effect/atom-react';
import { useService } from '@cloudbeaver/core-di';
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type Connection, ConnectionInfoProjectKey, ConnectionInfoResource, createConnectionParam } from '../../ConnectionInfoResource.js';
import { type ConnectionInfoOrigin, connectionOriginQuery, readConnectionOrigins } from '../state/connectionOriginQuery.js';
import { connectionReadContinuity, isConnectionReadBlocked } from '../state/ConnectionReadContinuity.js';

type Origins = ReadonlyArray<ConnectionInfoOrigin>;
type Query = Atom.Atom<AsyncResult.AsyncResult<Origins, unknown>>;
const empty: Query = Atom.make(AsyncResult.success([]));
const families = new WeakMap<EffectSession, (key: string) => Query>();

export function useProjectConnectionOrigins(projectIds: readonly string[]): Origins {
  const session = useEffectSession();
  const connectionInfoResource = useService(ConnectionInfoResource);
  let query = empty;

  if (session?.active && projectIds.length > 0) {
    let family = families.get(session);

    if (!family) {
      family = Atom.family(key => makeQuery(session, connectionInfoResource, JSON.parse(key) as string[]));
      families.set(session, family);
    }

    query = family(JSON.stringify([...new Set(projectIds)].sort()));
  }

  const result = useAtomSuspense(query, { includeFailure: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(
      () => {
        if (session?.active) {
          session.registry.refresh(query);
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }

  return result.value;
}

function makeQuery(session: EffectSession, connections: ConnectionInfoResource, projectIds: string[]): Query {
  const projects = new Set(projectIds);
  const alias = ConnectionInfoProjectKey(...projectIds);
  const revision = Atom.make(0);
  const watch = Atom.make(get => {
    const clear = () => {
      if (session.active) {
        get.registry.update(revision, value => value + 1);
      }
    };

    const invalidate = (key: ResourceKey<IConnectionInfoParams>) => {
      if (isResourceAlias(key) || ResourceKeyUtils.some(key, item => projects.has(item.projectId))) {
        clear();
      }
    };

    const create = (connection: Connection) => invalidate(createConnectionParam(connection));
    connections.onConnectionCreate.addHandler(create);
    connections.onDataOutdated.addHandler(invalidate);
    connections.onItemDelete.addHandler(invalidate);
    connections.onClear.addHandler(clear);
    get.addFinalizer(() => {
      connections.onConnectionCreate.removeHandler(create);
      connections.onDataOutdated.removeHandler(invalidate);
      connections.onItemDelete.removeHandler(invalidate);
      connections.onClear.removeHandler(clear);
    });
  });

  const membership = Atom.make(get => {
    get(watch);
    const accepted = get(revision);
    const continuity = get(connectionReadContinuity);
    const fence = connections.captureReadContinuity(session);

    return session.run(
      Effect.gen(function* loadProjectOrigins() {
        yield* Effect.yieldNow;

        if (continuity.interrupted || !fence.current()) {
          return yield* Effect.never;
        }

        const enter = () => {
          fence.enter();

          if (!session.active || session.registry.get(revision) !== accepted) {
            throw new Error('The project origin query was superseded');
          }
        };

        yield* Effect.try(enter);
        const admitted = yield* Effect.tryPromise({
          try: () => (connections.getException(alias) ? connections.refresh(alias) : connections.load(alias)),
          catch: cause => cause,
        });

        yield* Effect.try(enter);
        const transport = yield* Atom.get(sessionGraphQLTransport);

        if (!transport) {
          return yield* Effect.fail(new Error('The project origin session has no GraphQL transport'));
        }

        const identity = (projectId: string, id: string) => JSON.stringify([projectId, id]);
        const entries = new Map(
          admitted
            .filter(connection => connection && projects.has(connection.projectId))
            .map(connection => {
              const key = createConnectionParam(connection);
              const entry = connectionOriginQuery.entry(session, connections, key);

              return [identity(key.projectId, key.connectionId), { key, entry, seed: entry.captureSeed() }];
            }),
        );

        if (entries.size === 0) {
          return [];
        }

        const results = yield* readConnectionOrigins(transport, { projectIds }, enter);
        yield* Effect.try(enter);
        const byIdentity = new Map(results.map(origin => [identity(origin.projectId, origin.id), origin]));
        const complete = [];

        for (const [id, { key, entry, seed }] of entries) {
          const origin = byIdentity.get(id);

          if (origin && !connections.isReadAwaitingConsent(key)) {
            if (!seed(origin)) {
              // An exact read entered or completed after the bulk read captured this entry.
              yield* Effect.tryPromise(() => entry.load());
            }

            yield* Effect.try(enter);
            complete.push(entry);
          }
        }

        return complete;
      }).pipe(
        Effect.catchIf(
          cause => !fence.current() || isConnectionReadBlocked(cause),
          () => Effect.never,
        ),
      ),
    );
  });

  return Atom.readable(
    get =>
      AsyncResult.map(get(membership), entries =>
        entries.flatMap(entry => {
          const result = get(entry.snapshot);

          return result._tag === 'Success' && result.value ? [result.value] : [];
        }),
      ),
    refresh => refresh(membership),
  );
}
