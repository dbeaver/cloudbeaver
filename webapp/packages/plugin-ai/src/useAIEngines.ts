/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useAtomValue } from '@effect/atom-react';
import { useContext, useEffect, useMemo } from 'react';

import { aiEngineAdmission, aiEngineCatalog, type AIEngineDescriptors, captureAIEngineRead, emptyAIEngineCatalog } from './aiEngineCatalog.js';

export function useAIEngines(): { readonly data: AIEngineDescriptors; isLoading: () => boolean; reload: () => Promise<void> } {
  const session = useEffectSession();
  const sessionExpireService = useService(SessionExpireService);
  const admission = useAtomValue(aiEngineAdmission);
  const snapshot = useAtomValue(aiEngineCatalog);
  const errorContext = useContext(ErrorContext);
  const active = session?.active === true && !sessionExpireService.expired && admission !== null;
  const read = useMemo(
    () =>
      session && active
        ? captureAIEngineRead(session, () => !sessionExpireService.expired && session.registry.get(aiEngineAdmission) === admission)
        : null,
    [active, admission, session, sessionExpireService],
  );

  useEffect(() => {
    if (read && !snapshot.fresh && !snapshot.loading && !snapshot.failure) {
      void read.load().catch(() => {});
    }
  }, [read, snapshot]);

  const failure = active ? snapshot.failure : null;

  useEffect(() => {
    if (failure) {
      errorContext?.catch(failure);
    }
  }, [errorContext, failure]);

  return {
    get data() {
      if (failure) {
        throw failure;
      }

      if (read && !snapshot.loaded) {
        throw read.load().catch(() => {});
      }

      return active ? snapshot.rows : emptyAIEngineCatalog.rows;
    },
    isLoading: () => active && snapshot.loading,
    reload: async () => {
      await read?.load(true).catch(() => {});
    },
  };
}

// Credentials fields display the catalog, but their form part owns the preload.
export function useAIEngineDescriptors(): AIEngineDescriptors {
  const session = useEffectSession();
  const sessionExpireService = useService(SessionExpireService);
  const snapshot = useAtomValue(aiEngineCatalog);

  return session?.active && !sessionExpireService.expired ? snapshot.rows : emptyAIEngineCatalog.rows;
}
