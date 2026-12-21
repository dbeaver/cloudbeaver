/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense } from '@effect/atom-react';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { captureInventoryContinuity, connectionListStatusId, readConnectionInventory } from '../state/connectionInventory.js';
import { connectionReadConsentPending, connectionReadStatusSnapshot } from '../state/ConnectionReadStatuses.js';
import { projectConnectionChanges, connectionRowIdentity, projectConnectionRows } from '../state/ConnectionRows.js';
import { type ConnectionInfoOrigin, connectionOriginQuery, readConnectionOrigins } from '../state/connectionOriginQuery.js';
import { connectionReadContinuity, isConnectionReadBlocked } from '../state/ConnectionReadContinuity.js';

type Origins = ReadonlyArray<ConnectionInfoOrigin>;
type Query = Atom.Atom<AsyncResult.AsyncResult<Origins, unknown>>;
const empty: Query = Atom.make(AsyncResult.success([]));
const families = new WeakMap<EffectSession, (key: string) => Query>();

export function useProjectConnectionOrigins(projectIds: readonly string[]): Origins {
  const session = useEffectSession();
  let query = empty;

  if (session?.active && projectIds.length > 0) {
    let family = families.get(session);

    if (!family) {
      family = Atom.family(key => makeQuery(session, JSON.parse(key) as string[]));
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

function makeQuery(session: EffectSession, projectIds: string[]): Query {
  const projects = new Set(projectIds);
  const request = { kind: 'projects' as const, projectIds };
  const revision = projectConnectionChanges(JSON.stringify(projectIds));

  const membership = Atom.make(get => {
    const accepted = get(revision);
    const continuity = get(connectionReadContinuity);
    const fence = captureInventoryContinuity(session);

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
        const retry = !!session.registry.get(connectionReadStatusSnapshot(connectionListStatusId(request)))?.exception;
        yield* readConnectionInventory(session, request, retry);
        const admitted = session.registry.get(projectConnectionRows(JSON.stringify(projectIds)));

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
              const key = { projectId: connection.projectId, connectionId: connection.id };
              const entry = connectionOriginQuery.entry(session, key);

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

          if (origin && !session.registry.get(connectionReadConsentPending(connectionRowIdentity(key)))) {
            if (!seed(origin)) {
              // An exact read entered or completed after the bulk read captured this entry.
              yield* entry.read();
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
