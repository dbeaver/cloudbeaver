/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect } from 'effect';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { useEffect, useMemo, useState } from 'react';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { readConnectionInventory } from '../state/connectionInventory.js';
import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { connectionReadContinuity, isConnectionReadBlocked } from '../state/ConnectionReadContinuity.js';
import { connectionReadEpoch, connectionReadStatusSnapshot } from '../state/ConnectionReadStatuses.js';
import { connectionRowIdentity } from '../state/ConnectionRows.js';
import { useConnectionReadDemand } from './useConnectionReadDemand.js';
import { useConnectionReadStatus, useConnectionSnapshot } from './useConnectionSnapshot.js';

interface IConnectionExactRead {
  readonly connection: DatabaseConnection | undefined;
  readonly loading: boolean;
  readonly ready: boolean;
}

interface IConnectionExactQuery extends IConnectionExactRead {
  readonly exception: Error | null;
}

export function useConnectionExactRead(key: IConnectionInfoParams | null | undefined): IConnectionExactRead {
  const result = useConnectionExactQuery(key);

  if (result.exception) {
    throw result.exception;
  }

  return result;
}

export function useConnectionExactQuery(key: IConnectionInfoParams | null | undefined): IConnectionExactQuery {
  const session = useEffectSession();
  const projectId = key?.projectId;
  const connectionId = key?.connectionId;
  const demand = useMemo(
    () => (session?.active && projectId !== undefined && connectionId !== undefined ? { projectId, connectionId } : null),
    [session, projectId, connectionId],
  );

  const connection = useConnectionSnapshot(demand);
  const status = useConnectionReadStatus(demand);
  const invalidation = status?.invalidation;
  const epoch = useAtomValue(connectionReadEpoch);
  const continuity = useAtomValue(connectionReadContinuity);
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{
    readonly demand: IConnectionInfoParams;
    readonly epoch: number;
    readonly continuity: typeof continuity;
    readonly attempt: number;
    readonly invalidation?: object;
    readonly error?: LoadingError;
  }>();

  const outcome =
    settled?.demand === demand &&
    settled.epoch === epoch &&
    settled.continuity === continuity &&
    settled.attempt === attempt &&
    settled.invalidation === invalidation
      ? settled
      : undefined;

  const needsRead = !!demand && !status?.awaitingConsent && !status?.exception && (!status?.loaded || status.outdated);

  useConnectionReadDemand(!!demand);

  useEffect(() => {
    if (!session?.active || !demand || !needsRead || continuity.interrupted) {
      return;
    }

    let listening = true;
    const isCurrent = () =>
      session.active && session.registry.get(connectionReadEpoch) === epoch && session.registry.get(connectionReadContinuity) === continuity;

    const controller = new AbortController();
    void Effect.runPromise(readConnectionInventory(session, { kind: 'exact', keys: [demand] }), { signal: controller.signal }).then(
      () => {
        if (listening && isCurrent()) {
          setSettled({ demand, epoch, continuity, attempt, invalidation });
        }
      },
      cause => {
        if (
          !isConnectionReadBlocked(cause) &&
          listening &&
          isCurrent() &&
          !session.registry.get(connectionReadStatusSnapshot(connectionRowIdentity(demand)))?.exception
        ) {
          setSettled({
            demand,
            epoch,
            continuity,
            attempt,
            invalidation,
            error: new LoadingError(
              () => {
                if (isCurrent()) {
                  setAttempt(revision => revision + 1);
                }
              },
              undefined,
              { cause },
            ),
          });
        }
      },
    );

    return () => {
      listening = false;
      controller.abort();
    };
  }, [attempt, continuity, demand, epoch, invalidation, needsRead, session]);

  return {
    connection,
    loading: !!status?.connecting || !!status?.loading || (!!demand && continuity.interrupted) || (needsRead && !status?.loaded && !outcome),
    ready: !continuity.interrupted && status?.loaded === true && !status.outdated && !status.awaitingConsent,
    exception: continuity.interrupted || status?.awaitingConsent ? null : (status?.exception ?? (needsRead ? outcome?.error : undefined) ?? null),
  };
}
