/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import type { ConnectionExecutionContext } from '@cloudbeaver/core-connections';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';

import { sessionTransactionCounts } from './SessionTransactionCounts.js';

const emptySnapshot = () => undefined;
const emptySubscription = () => () => {};

export function useTransactionLogCount(transaction: ConnectionExecutionContext | undefined): number | undefined {
  const session = useEffectSession();
  const subscribeCounts = useCallback(
    (listener: () => void) => (session?.active ? session.registry.subscribe(sessionTransactionCounts, listener) : emptySubscription()),
    [session],
  );

  const getCounts = useCallback(() => (session?.active ? session.registry.get(sessionTransactionCounts) : null), [session]);
  const counts = useSyncExternalStore(subscribeCounts, getCounts);
  const errors = useContext(ErrorContext);
  const contextId = transaction?.context?.id;
  const binding = useMemo(() => (transaction && contextId !== undefined ? counts?.bind(transaction) : undefined), [transaction, contextId, counts]);

  const snapshot = useSyncExternalStore(binding?.subscribe ?? emptySubscription, binding?.getSnapshot ?? emptySnapshot);
  const error = snapshot?.error;

  useEffect(() => {
    if (snapshot && error !== undefined && binding) {
      errors?.catch(new LoadingError(() => binding.retry(snapshot), undefined, { cause: error }));
    }
  }, [binding, snapshot, error, errors]);

  return snapshot?.count;
}
