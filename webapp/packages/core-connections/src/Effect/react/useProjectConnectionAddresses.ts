/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense } from '@effect/atom-react';
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { useService } from '@cloudbeaver/core-di';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type Connection, ConnectionInfoProjectKey, ConnectionInfoResource, createConnectionParam } from '../../ConnectionInfoResource.js';
import { type ConnectionInfoCustomOptions, readConnectionCustomOptions } from '../compatibility/readConnectionCustomOptions.js';
import { connectionReadContinuity, isConnectionReadBlocked } from '../state/ConnectionReadContinuity.js';

export type ConnectionAddress = Pick<ConnectionInfoCustomOptions, 'id' | 'projectId' | 'name' | 'driverId' | 'host' | 'port'>;

type Addresses = ReadonlyArray<ConnectionAddress>;
type AddressQuery = Atom.Atom<AsyncResult.AsyncResult<Addresses, unknown>>;
const empty: AddressQuery = Atom.make(AsyncResult.success([]));
const families = new WeakMap<EffectSession, (key: string) => AddressQuery>();

export function useProjectConnectionAddresses(projectIds: readonly string[]): Addresses {
  const session = useEffectSession();
  const connectionInfoResource = useService(ConnectionInfoResource);
  const query = session?.active && projectIds.length ? addressQuery(session, connectionInfoResource, projectIds) : empty;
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

function addressQuery(session: EffectSession, connections: ConnectionInfoResource, projectIds: readonly string[]): AddressQuery {
  let family = families.get(session);

  if (!family) {
    family = Atom.family(key => makeQuery(session, connections, JSON.parse(key) as string[]));
    families.set(session, family);
  }

  return family(JSON.stringify([...new Set(projectIds)].sort()));
}

function makeQuery(session: EffectSession, connections: ConnectionInfoResource, projectIds: string[]): AddressQuery {
  const projects = new Set(projectIds);
  const revision = Atom.make(0);
  const watch = Atom.make(get => {
    const invalidate = (key: ResourceKey<IConnectionInfoParams>) => {
      if (session.active && (isResourceAlias(key) || ResourceKeyUtils.some(key, item => projects.has(item.projectId)))) {
        get.registry.update(revision, value => value + 1);
      }
    };

    const create = (connection: Connection) => invalidate(createConnectionParam(connection));
    connections.onConnectionCreate.addHandler(create);
    connections.onDataOutdated.addHandler(invalidate);
    connections.onItemDelete.addHandler(invalidate);
    get.addFinalizer(() => {
      connections.onConnectionCreate.removeHandler(create);
      connections.onDataOutdated.removeHandler(invalidate);
      connections.onItemDelete.removeHandler(invalidate);
    });
  });

  return Atom.make(get => {
    get(watch);
    const accepted = get(revision);
    const continuity = get(connectionReadContinuity);
    const fence = connections.captureReadContinuity(session);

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
        const alias = ConnectionInfoProjectKey(...projectIds);
        yield* Effect.tryPromise({
          try: () => (connections.getException(alias) ? connections.refresh(alias) : connections.load(alias)),
          catch: cause => cause,
        });

        yield* Effect.try(enter);
        const candidates = yield* readConnectionCustomOptions(session, { projectIds }, enter);
        yield* Effect.try({ try: enter, catch: cause => cause });

        return candidates.flatMap(({ id, projectId, name, driverId, host, port }) =>
          projects.has(projectId) &&
          connections.get({ projectId, connectionId: id }) &&
          !connections.isReadAwaitingConsent({ projectId, connectionId: id })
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
