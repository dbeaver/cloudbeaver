/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

class AdministrationScreenStorageInputs extends Context.Service<AdministrationScreenStorageInputs, () => () => Promise<void>>()(
  'cloudbeaver/AdministrationScreenStorageInputs',
) {}

const administrationScreenStorageLayer = Layer.effectDiscard(
  Effect.gen(function* installAdministrationScreenStorage() {
    const retain = yield* AdministrationScreenStorageInputs;

    yield* Effect.acquireRelease(Effect.sync(retain), release => Effect.promise(release));
  }),
);

export function registerAdministrationScreenStorage(registration: ApplicationRegistration, retain: () => () => Promise<void>): void {
  registration.acquire(administrationScreenStorageLayer, Context.make(AdministrationScreenStorageInputs, retain));
}
