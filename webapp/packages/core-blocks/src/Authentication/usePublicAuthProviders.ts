/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AuthProvider } from '@cloudbeaver/core-authentication';
import {
  emptyPublicAuthProviders,
  type IPublicAuthProviderSnapshot,
  loadPublicAuthProviders,
  publicAuthProviders,
} from '@cloudbeaver/core-authentication/Effect/state/publicAuthProviders.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useContext, useEffect, useMemo } from 'react';

import { ErrorContext } from '../ErrorContext.js';

const noIds: readonly string[] = Object.freeze([]);
const enabledAuthProviderIds = Atom.make(get => {
  const config = get(serverConfigurationState);
  return config ? (Option.getOrUndefined(AsyncResult.value(get(config.query)))?.enabledAuthProviders ?? noIds) : noIds;
});

export function useEnabledAuthProviderIds(): readonly string[] {
  const session = useEffectSession();
  const ids = useAtomValue(enabledAuthProviderIds);

  return session?.active ? ids : noIds;
}

export function useEnabledConfigurableAuthProviders(): readonly AuthProvider[] {
  const { rows } = usePublicAuthProviders();
  const ids = useEnabledAuthProviderIds();

  return rows.filter(provider => provider.configurable && ids.includes(provider.id));
}

export function usePublicAuthProviders(active = true): IPublicAuthProviderSnapshot & { readRows: () => readonly AuthProvider[] } {
  const session = useEffectSession();
  const value = useAtomValue(publicAuthProviders);
  const errors = useContext(ErrorContext);
  const snapshot = session?.active ? value : emptyPublicAuthProviders;
  const failure = useMemo(() => {
    const cause = snapshot.exception;

    return active && session?.active && cause
      ? new LoadingError(
          () => {
            if (session.active && session.registry.get(publicAuthProviders).exception === cause) {
              void loadPublicAuthProviders(session, true).catch(() => {});
            }
          },
          undefined,
          { cause },
        )
      : null;
  }, [active, session, snapshot.exception]);

  useEffect(() => {
    if (active && session?.active && !snapshot.fresh && !snapshot.loading && !snapshot.exception) {
      void loadPublicAuthProviders(session).catch(() => {});
    }
  }, [active, session, snapshot]);

  useEffect(() => {
    if (failure && session?.active && session.registry.get(publicAuthProviders).exception === snapshot.exception) {
      errors?.catch(failure);
    }
  }, [errors, failure, session, snapshot.exception]);

  return {
    ...snapshot,
    readRows() {
      if (session?.active && active && !snapshot.loaded && !snapshot.exception) {
        throw Promise.resolve()
          .then(() => loadPublicAuthProviders(session))
          .catch(() => {});
      }

      if (failure && (!snapshot.loaded || !errors)) {
        throw failure;
      }

      return snapshot.rows;
    },
  };
}
