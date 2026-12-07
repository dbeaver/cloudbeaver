/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { Context, Effect, Layer } from 'effect';

import type { SessionExpireWarningRegistration } from './SessionExpireWarningRegistration.js';

class SessionExpireWarningOwner extends Context.Service<SessionExpireWarningOwner, SessionExpireWarningRegistration>()(
  'cloudbeaver/SessionExpireWarningOwner',
) {}

const sessionExpireWarningLayer = Layer.effectDiscard(
  Effect.gen(function* installSessionExpireWarning() {
    const registration = yield* SessionExpireWarningOwner;

    yield* Effect.addFinalizer(() => Effect.sync(() => registration.dispose()));
    yield* Effect.sync(() => registration.register());
  }),
);

export function activateSessionExpireWarning(application: ApplicationRegistration, registration: SessionExpireWarningRegistration): void {
  application.acquire(sessionExpireWarningLayer, Context.make(SessionExpireWarningOwner, registration));
}
