/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { IExecutor } from '@cloudbeaver/core-executor';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { AdministrationScreenEvents } from './AdministrationScreenEvents.js';

export function registerAdministrationPermissionCheck(
  registration: ApplicationRegistration,
  executor: IExecutor,
  check: () => Promise<void>,
): boolean {
  const { ensurePermissions } = Context.get(registration.acquire(AdministrationScreenEvents.layer, Context.empty()), AdministrationScreenEvents);

  if (ensurePermissions !== executor) {
    return false;
  }

  const contribution = Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.sync(() => {
        let active = true;
        const handler = () => (active ? check() : undefined);

        ensurePermissions.addHandler(handler);

        return () => {
          active = false;
          ensurePermissions.removeHandler(handler);
        };
      }),
      release => Effect.sync(release),
    ),
  );

  registration.acquire(contribution, Context.empty());

  return true;
}
