/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { App, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { Context, Effect, Layer } from 'effect';

import { SessionExpireService } from '../../SessionExpireService.js';
import { ApplicationRegistration } from './ApplicationRegistration.js';

class SessionExpiryInterceptorInputs extends Context.Service<SessionExpiryInterceptorInputs, () => () => void>()(
  'cloudbeaver/SessionExpiryInterceptorInputs',
) {}

const sessionExpiryInterceptorLayer = Layer.effectDiscard(
  Effect.gen(function* installSessionExpiryInterceptor() {
    const retain = yield* SessionExpiryInterceptorInputs;

    yield* Effect.acquireRelease(Effect.sync(retain), release => Effect.sync(release));
  }),
);

export function registerSessionExpiryInterceptor(registerBootstrapSlot: RegisterBootstrapSlot): void {
  registerBootstrapSlot(provider => {
    const expiry = provider.getService(SessionExpireService);
    const [registration] = provider.getServices(ApplicationRegistration);

    if (!registration) {
      return expiry;
    }

    const app = provider.getService(App);
    const retain = () => expiry.retainInterceptor(() => app.getServiceProvider() === provider);

    return {
      register: () => {
        registration.acquire(sessionExpiryInterceptorLayer, Context.make(SessionExpiryInterceptorInputs, retain));
      },
      load: () => {},
    };
  });
}
