/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomSuspense, useAtomValue } from '@effect/atom-react';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfoResource } from '../../ConnectionInfoResource.js';
import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { connectionReadContinuity, isConnectionReadBlocked } from '../state/ConnectionReadContinuity.js';
import { connectionReadEpoch, connectionReadStatusSnapshot } from '../state/ConnectionReadStatuses.js';
import { connectionRowIdentity } from '../state/ConnectionRows.js';
import { useConnectionReadDemand } from './useConnectionReadDemand.js';
import { useConnectionReadStatus, useConnectionSnapshot } from './useConnectionSnapshot.js';

type ReadGate = Atom.Atom<AsyncResult.AsyncResult<void, unknown>>;

const settled: ReadGate = Atom.make(AsyncResult.success(undefined));
const unread = Symbol();
const families = new WeakMap<EffectSession, (id: string) => ReadGate>();

export function useSuspenseConnectionExactRead(key: IConnectionInfoParams | null): {
  readonly connection: DatabaseConnection | undefined;
  readonly loading: boolean;
} {
  const session = useEffectSession();
  const connectionInfoResource = useService(ConnectionInfoResource);
  const connection = useConnectionSnapshot(key);
  const status = useConnectionReadStatus(key);
  const { interrupted } = useAtomValue(connectionReadContinuity);
  const query = session?.active && key ? readGate(session, connectionInfoResource, key) : settled;
  const active = status?.exception && !status.awaitingConsent ? settled : query;

  useConnectionReadDemand(session?.active === true && key !== null);
  const result = useAtomValue(active);
  useAtomSuspense(status?.loaded ? settled : active, { includeFailure: true, suspendOnWaiting: true });

  if (!interrupted && !status?.awaitingConsent && status?.exception) {
    throw status.exception;
  }

  if (!interrupted && !status?.awaitingConsent && result._tag === 'Failure' && !result.waiting) {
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

  return { connection, loading: !!status?.loading || (!!key && interrupted) || (!!status?.outdated && result.waiting) };
}

function readGate(session: EffectSession, connections: ConnectionInfoResource, key: IConnectionInfoParams): ReadGate {
  let family = families.get(session);

  if (!family) {
    family = Atom.family(id => {
      const [projectId, connectionId] = JSON.parse(id) as [string, string];
      const key = { projectId, connectionId };
      const status = connectionReadStatusSnapshot(id);
      const invalidation = Atom.make(get => {
        const current = get(status);

        return current?.invalidation ?? (current?.loaded ? undefined : unread);
      });

      return Atom.make(get => {
        const epoch = get(connectionReadEpoch);
        const continuity = get(connectionReadContinuity);
        get(invalidation);

        return session.run(
          Effect.gen(function* demandConnection() {
            yield* Effect.yieldNow;

            if (!session.active || session.registry.get(connectionReadEpoch) !== epoch) {
              return yield* Effect.interrupt;
            }

            if (
              continuity.interrupted ||
              session.registry.get(connectionReadContinuity) !== continuity ||
              session.registry.get(status)?.awaitingConsent
            ) {
              return yield* Effect.never;
            }

            yield* Effect.tryPromise({ try: () => connections.load(key), catch: cause => cause }).pipe(
              Effect.catchIf(isConnectionReadBlocked, () => Effect.never),
            );
          }),
        );
      });
    });

    families.set(session, family);
  }

  return family(connectionRowIdentity(key));
}
