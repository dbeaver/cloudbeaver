/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { ConnectionsManagerService, IRequireConnectionExecutorData } from '@cloudbeaver/core-connections';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

export function retainConnectionDialogHandler(
  executor: ConnectionsManagerService['connectionExecutor'],
  open: (
    data: IRequireConnectionExecutorData,
    context: IExecutionContextProvider<IRequireConnectionExecutorData>,
    isAttached: () => boolean,
  ) => Promise<void>,
  registration?: ApplicationRegistration,
): () => void {
  function attach(): () => void {
    let attached = true;
    const isAttached = () => attached;
    const handler = (data: IRequireConnectionExecutorData, context: IExecutionContextProvider<IRequireConnectionExecutorData>) =>
      open(data, context, isAttached);

    executor.addHandler(handler);

    return () => {
      attached = false;
      executor.removeHandler(handler);
    };
  }

  if (!registration) {
    return attach();
  }

  let detach: (() => void) | undefined;
  const release = () => {
    const current = detach;
    detach = undefined;
    current?.();
  };

  registration.acquire(
    Layer.effectDiscard(
      Effect.acquireRelease(
        Effect.sync(() => {
          detach = attach();
        }),
        () => Effect.sync(release),
      ),
    ),
    Context.empty(),
  );

  return release;
}
