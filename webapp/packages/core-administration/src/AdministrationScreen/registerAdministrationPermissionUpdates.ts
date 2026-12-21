/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { SessionPermissionsResource } from '@cloudbeaver/core-root';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

type PermissionUpdates = Pick<SessionPermissionsResource['onDataUpdate'], 'addPostHandler' | 'removePostHandler'>;

class AdministrationPermissionUpdateInputs extends Context.Service<
  AdministrationPermissionUpdateInputs,
  { readonly updates: PermissionUpdates; readonly checkCurrentRoute: () => void }
>()('cloudbeaver/AdministrationPermissionUpdateInputs') {}

const administrationPermissionUpdatesLayer = Layer.effectDiscard(
  Effect.gen(function* installAdministrationPermissionUpdates() {
    const { updates, checkCurrentRoute } = yield* AdministrationPermissionUpdateInputs;
    let active = true;
    const handler = () => {
      if (active) {
        checkCurrentRoute();
      }
    };

    yield* Effect.acquireRelease(
      Effect.sync(() => {
        updates.addPostHandler(handler);
      }),
      () =>
        Effect.sync(() => {
          active = false;
          updates.removePostHandler(handler);
        }),
    );
  }),
);

export function registerAdministrationPermissionUpdates(
  registration: ApplicationRegistration,
  updates: PermissionUpdates,
  checkCurrentRoute: () => void,
): void {
  registration.acquire(administrationPermissionUpdatesLayer, Context.make(AdministrationPermissionUpdateInputs, { updates, checkCurrentRoute }));
}
