/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { type ServerConfig, ServerConfigResource, SessionExpireService } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { ServerConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/createServerConfigurationState.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useContext, useEffect, useMemo } from 'react';

import { ErrorContext } from './ErrorContext.js';

const initial = Atom.make<Atom.Type<ServerConfigurationState['query']>>(AsyncResult.initial());
const loading = new WeakMap<EffectSession, Promise<void>>();

function waitForConfiguration(session: EffectSession, state: ServerConfigurationState): Promise<void> {
  const pending = loading.get(session);

  if (pending) {
    return pending;
  }

  const completion = Effect.runPromiseExit(session.run(state.readSnapshot)).then(() => {
    if (loading.get(session) === completion) {
      loading.delete(session);
    }
  });
  loading.set(session, completion);

  return completion;
}

export function useServerConfig(active = true): { readonly data: ServerConfig | null; readonly resource: ServerConfigResource } {
  const resource = useService(ServerConfigResource);
  const expiry = useService(SessionExpireService);

  return useServerConfigWith(resource, expiry, active);
}

export function useServerConfigWith(
  resource: ServerConfigResource,
  expiry: Pick<SessionExpireService, 'expired'>,
  active = true,
): ReturnType<typeof useServerConfig> {
  const errors = useContext(ErrorContext);
  const session = useEffectSession();
  const state = useAtomValue(serverConfigurationState);
  const query = active && session?.active && !expiry.expired && state ? state.query : initial;
  const result = useAtomValue(query);
  const failure = useMemo(() => {
    if (!session?.active || !state || result._tag !== 'Failure' || result.waiting || Cause.hasInterruptsOnly(result.cause)) {
      return null;
    }

    return new LoadingError(
      () => {
        if (
          session.active &&
          !expiry.expired &&
          session.registry.get(serverConfigurationState) === state &&
          session.registry.get(state.query) === result
        ) {
          void Effect.runPromiseExit(session.run(state.refreshSnapshot));
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }, [expiry, result, session, state]);

  useEffect(() => {
    if (session?.active && failure) {
      errors?.catch(failure);
    }
  }, [errors, failure, session]);

  return {
    resource,
    get data() {
      if (!session?.active) {
        return null;
      }

      // This is the same detached presentation used by imperative consumers
      // and DevTools; fetching and retry belong to the native query.
      const display = resource.data;

      if (display !== null || query === initial || !state) {
        return display;
      }

      if (failure) {
        throw failure;
      }

      if (result._tag === 'Initial' || result.waiting) {
        throw waitForConfiguration(session, state);
      }

      return null;
    },
  };
}
