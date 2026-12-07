/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { useEffect } from 'react';

import { type AIProfile, AIProfilesResource } from '../../AIProfilesResource.js';
import { aiProfileCatalog, emptyAIProfileCatalog } from '../state/aiProfileCatalog.js';

export function useAIProfiles(): { data: readonly AIProfile[]; isLoading: () => boolean; reload: () => Promise<void> } {
  const session = useEffectSession();
  const aiProfilesResource = useService(AIProfilesResource);
  const sessionExpireService = useService(SessionExpireService);
  const snapshot = useAtomValue(aiProfileCatalog);
  const active = session?.active === true && !sessionExpireService.expired;

  useEffect(() => (active ? aiProfilesResource.retainWorkspace() : undefined), [active, aiProfilesResource, session]);

  useEffect(() => {
    if (active && snapshot.complete && !snapshot.fresh && !snapshot.loading && !snapshot.failure) {
      void aiProfilesResource.read(session).catch(() => {});
    }
  }, [active, aiProfilesResource, session, snapshot]);

  if (active && snapshot.failure) {
    const failed = snapshot.failure;

    throw new LoadingError(
      () => {
        if (session.active && session.registry.get(aiProfileCatalog).failure === failed) {
          void aiProfilesResource.read(session, true).catch(() => {});
        }
      },
      undefined,
      { cause: Cause.squash(failed.cause) },
    );
  }

  if (active && !snapshot.complete) {
    throw aiProfilesResource.read(session).catch(() => {});
  }

  return {
    data: active ? snapshot.rows : emptyAIProfileCatalog.rows,
    isLoading: () => active && snapshot.loading,
    reload: async () => {
      if (active) {
        await aiProfilesResource.read(session, true);
      }
    },
  };
}
