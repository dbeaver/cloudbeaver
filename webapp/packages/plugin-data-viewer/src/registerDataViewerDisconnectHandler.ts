/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { ConnectionsManagerService, IConnectionExecutorData } from '@cloudbeaver/core-connections';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

export function registerDataViewerDisconnectHandler(
  registration: ApplicationRegistration,
  onDisconnect: ConnectionsManagerService['onDisconnect'],
  disconnect: (
    data: IConnectionExecutorData,
    contexts: IExecutionContextProvider<IConnectionExecutorData>,
    isAttached: () => boolean,
  ) => Promise<void>,
): void {
  const contribution = Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.sync(() => {
        let attached = true;
        const isAttached = () => attached;
        const handler = (data: IConnectionExecutorData, contexts: IExecutionContextProvider<IConnectionExecutorData>) =>
          disconnect(data, contexts, isAttached);

        onDisconnect.addHandler(handler);

        return () => {
          attached = false;
          onDisconnect.removeHandler(handler);
        };
      }),
      release => Effect.sync(release),
    ),
  );

  registration.acquire(contribution, Context.empty());
}
