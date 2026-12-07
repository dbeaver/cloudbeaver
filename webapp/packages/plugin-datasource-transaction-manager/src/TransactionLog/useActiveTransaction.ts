/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionExecutionContext, ExecutionContextSubscription } from '@cloudbeaver/core-connections';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useCallback, useSyncExternalStore } from 'react';

export interface IActiveTransactionSource {
  readonly read: (session: EffectSession) => ConnectionExecutionContext | undefined;
  readonly subscribe: ExecutionContextSubscription;
}

export function useActiveTransaction(source: IActiveTransactionSource): ConnectionExecutionContext | undefined {
  const session = useEffectSession();
  const getSnapshot = useCallback(() => (session?.active ? source.read(session) : undefined), [session, source]);
  const subscribe = useCallback((listener: () => void) => (session?.active ? source.subscribe(session, listener) : () => {}), [session, source]);

  return useSyncExternalStore(subscribe, getSnapshot);
}
