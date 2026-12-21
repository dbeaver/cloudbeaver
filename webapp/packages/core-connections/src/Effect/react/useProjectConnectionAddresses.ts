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
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { captureInventoryContinuity, connectionListStatusId, readConnectionInventory } from '../state/connectionInventory.js';
import { connectionReadConsentPending, connectionReadStatusSnapshot } from '../state/ConnectionReadStatuses.js';
import { projectConnectionChanges, connectionRowIdentity, projectConnectionRows } from '../state/ConnectionRows.js';
import { type ConnectionInfoCustomOptions, readConnectionCustomOptions } from '../compatibility/readConnectionCustomOptions.js';
import { connectionReadContinuity, isConnectionReadBlocked } from '../state/ConnectionReadContinuity.js';

export type ConnectionAddress = Pick<ConnectionInfoCustomOptions, 'id' | 'projectId' | 'name' | 'driverId' | 'host' | 'port'>;

type Addresses = ReadonlyArray<ConnectionAddress>;
type AddressQuery = Atom.Atom<AsyncResult.AsyncResult<Addresses, unknown>>;
const empty: AddressQuery = Atom.make(AsyncResult.success([]));
const families = new WeakMap<EffectSession, (key: string) => AddressQuery>();

export function useProjectConnectionAddresses(projectIds: readonly string[]): Addresses {
  const session = useEffectSession();
  const query = session?.active && projectIds.length ? addressQuery(session, projectIds) : empty;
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

function addressQuery(session: EffectSession, projectIds: readonly string[]): AddressQuery {
  let family = families.get(session);

  if (!family) {
    family = Atom.family(key => makeQuery(session, JSON.parse(key) as string[]));
    families.set(session, family);
  }

  return family(JSON.stringify([...new Set(projectIds)].sort()));
}

function makeQuery(session: EffectSession, projectIds: string[]): AddressQuery {
  const projects = new Set(projectIds);
  const revision = projectConnectionChanges(JSON.stringify(projectIds));

  return Atom.make(get => {
    const accepted = get(revision);
    const continuity = get(connectionReadContinuity);
    const fence = captureInventoryContinuity(session);

    return session.run(
      Effect.gen(function* readAddresses() {
        yield* Effect.yieldNow;

        if (continuity.interrupted || !fence.current()) {
          return yield* Effect.never;
        }

        const enter = () => {
          fence.enter();

          if (!session.active || session.registry.get(revision) !== accepted) {
            throw new Error('The project connection addresses query was superseded');
          }
        };

        yield* Effect.try(enter);
        const request = { kind: 'projects' as const, projectIds };
        const retry = !!session.registry.get(connectionReadStatusSnapshot(connectionListStatusId(request)))?.exception;
        yield* readConnectionInventory(session, request, retry);

        yield* Effect.try(enter);
        const candidates = yield* readConnectionCustomOptions(session, { projectIds }, enter);
        yield* Effect.try({ try: enter, catch: cause => cause });

        const listed = new Set(
          session.registry
            .get(projectConnectionRows(JSON.stringify(projectIds)))
            .map(({ projectId, id }) => connectionRowIdentity({ projectId, connectionId: id })),
        );

        return candidates.flatMap(({ id, projectId, name, driverId, host, port }) =>
          projects.has(projectId) &&
          listed.has(connectionRowIdentity({ projectId, connectionId: id })) &&
          !session.registry.get(connectionReadConsentPending(connectionRowIdentity({ projectId, connectionId: id })))
            ? [{ id, projectId, name, driverId, host, port }]
            : [],
        );
      }).pipe(
        Effect.catchIf(
          cause => !fence.current() || isConnectionReadBlocked(cause),
          () => Effect.never,
        ),
      ),
    );
  });
}
