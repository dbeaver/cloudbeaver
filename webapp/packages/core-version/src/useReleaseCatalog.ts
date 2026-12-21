/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSessionLocale, useSessionExpiry } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useAtomValue } from '@effect/atom-react';
import { Effect } from 'effect';
import { useEffect } from 'react';

import type { ReleaseCatalog } from './ReleaseCatalog.js';
import { loadReleaseCatalog, releaseCatalogSnapshot } from './releaseCatalogState.js';

export function useReleaseCatalog(): {
  readonly catalog: ReleaseCatalog | undefined;
  readonly loading: boolean;
  readonly error: Error | undefined;
  readonly retry: () => void;
} {
  const session = useEffectSession();
  const currentLocale = useSessionLocale();
  const sessionExpireService = useSessionExpiry();
  const snapshot = useAtomValue(releaseCatalogSnapshot);
  const active = session?.active === true && !sessionExpireService.expired;

  useEffect(() => {
    if (session && active && snapshot.status === 'idle') {
      void Effect.runPromiseExit(loadReleaseCatalog(session, currentLocale, sessionExpireService));
    }
  }, [session, active, snapshot, currentLocale, sessionExpireService]);

  return {
    catalog: active && snapshot.status === 'ready' ? snapshot.catalog : undefined,
    loading: active && (snapshot.status === 'idle' || snapshot.status === 'loading'),
    error: active && snapshot.status === 'error' ? snapshot.error : undefined,
    retry() {
      if (session && active && snapshot.status === 'error') {
        void Effect.runPromiseExit(loadReleaseCatalog(session, currentLocale, sessionExpireService, snapshot));
      }
    },
  };
}
