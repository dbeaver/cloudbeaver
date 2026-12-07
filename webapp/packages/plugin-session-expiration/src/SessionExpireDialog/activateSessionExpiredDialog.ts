/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { Context, Effect, Layer } from 'effect';

type InstallExpiredDialog = () => () => void;

class SessionExpiredDialogOwner extends Context.Service<SessionExpiredDialogOwner, InstallExpiredDialog>()('cloudbeaver/SessionExpiredDialogOwner') {}

const sessionExpiredDialogLayer = Layer.effectDiscard(
  Effect.gen(function* installSessionExpiredDialog() {
    const install = yield* SessionExpiredDialogOwner;

    yield* Effect.acquireRelease(Effect.sync(install), release => Effect.sync(release));
  }),
);

export function activateSessionExpiredDialog(registration: ApplicationRegistration, install: InstallExpiredDialog): void {
  registration.acquire(sessionExpiredDialogLayer, Context.make(SessionExpiredDialogOwner, install));
}
