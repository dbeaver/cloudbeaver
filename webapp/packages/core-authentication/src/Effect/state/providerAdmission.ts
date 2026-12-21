/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectRuntimeService } from '@cloudbeaver/core-root/Effect/lifecycle/EffectRuntimeService.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import { AUTH_PROVIDER_LOCAL_ID } from '../../AUTH_PROVIDER_LOCAL_ID.js';
import { hasAuthToken } from '../domain/hasAuthToken.js';
import { readActiveUser } from './ActiveUserQuery.js';
import { publicAuthProviders, readPublicAuthProviders } from './publicAuthProviders.js';

interface IProviderLogin {
  readonly wait: () => Promise<void>;
  readonly open: (providerId: string, configurationId: string | undefined, current: () => boolean) => Promise<void>;
}

const providerLogin = Atom.make<IProviderLogin | null>(null).pipe(Atom.keepAlive);

export function registerProviderLogin(application: EffectRuntimeService['Service'], login: IProviderLogin): () => void {
  let release: (() => void) | undefined;
  const stop = application.registry.subscribe(
    application.session,
    result => {
      release?.();
      release = undefined;

      if (result._tag !== 'Success' || !result.value.active) {
        return;
      }

      const session = result.value;
      session.registry.set(providerLogin, login);
      release = () => {
        if (session.active && session.registry.get(providerLogin) === login) {
          session.registry.set(providerLogin, null);
        }
      };
    },
    { immediate: true },
  );

  return () => {
    stop();
    release?.();
  };
}

export function requireAuthProvider(
  session: EffectSession,
  providerId: string,
  configurationId?: string,
  current: () => boolean = () => true,
): Promise<boolean> {
  const login = session.active && session.registry.get(providerLogin);

  if (!login || !current()) {
    return Promise.resolve(false);
  }

  const active = () => session.active && session.registry.get(providerLogin) === login && current();
  const authorize = Effect.gen(function* authorizeProvider() {
    if (!active()) {
      return false;
    }

    yield* Effect.tryPromise({ try: login.wait, catch: cause => cause });

    if (!active() || providerId === AUTH_PROVIDER_LOCAL_ID) {
      return active();
    }

    const providers = yield* readPublicAuthProviders(session, false, active);
    const admitted = () => {
      if (!active()) {
        return false;
      }

      const snapshot = session.registry.get(publicAuthProviders);

      return snapshot.fresh && snapshot.rows === providers;
    };

    if (!admitted() || !providers.some(provider => provider.id === providerId)) {
      return false;
    }

    const user = yield* readActiveUser(session);

    if (!admitted()) {
      return false;
    }

    if (hasAuthToken(user, providerId, configurationId)) {
      return true;
    }

    yield* Effect.tryPromise({ try: signal => login.open(providerId, configurationId, () => !signal.aborted && admitted()), catch: cause => cause });

    if (!admitted()) {
      return false;
    }

    const refreshed = yield* readActiveUser(session);

    return admitted() && hasAuthToken(refreshed, providerId, configurationId);
  });

  return Effect.runPromise(session.run(authorize)).then(
    result => active() && result,
    cause => {
      if (active()) {
        throw cause;
      }

      return false;
    },
  );
}
