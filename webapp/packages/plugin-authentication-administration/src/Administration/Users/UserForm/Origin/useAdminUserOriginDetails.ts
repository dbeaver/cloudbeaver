/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext, useEffect, useMemo } from 'react';

import type { UsersResource } from '@cloudbeaver/core-authentication';
import {
  type AdminUserOriginDetails,
  adminUserOriginDetailsSnapshot,
  loadAdminUserOriginDetails,
} from '@cloudbeaver/core-authentication/Effect/state/adminUserOriginDetails.js';
import { ErrorContext } from '@cloudbeaver/core-blocks';
import type { SessionExpireService } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';

export function useAdminUserOriginDetails(
  session: EffectSession | null,
  expiry: SessionExpireService,
  users: UsersResource,
  userId: string | null,
): { readonly data: AdminUserOriginDetails | undefined } {
  const { available, entry } = useAtomValue(adminUserOriginDetailsSnapshot(userId));
  const errorContext = useContext(ErrorContext);
  const active = session?.active === true && !expiry.expired && available && userId !== null;
  const failure = useMemo(() => {
    if (!active || entry?.kind !== 'failed') {
      return null;
    }

    return new LoadingError(
      () => {
        void loadAdminUserOriginDetails(session, users, expiry, userId, entry);
      },
      entry.cause instanceof Error ? entry.cause.message : undefined,
      { cause: entry.cause },
    );
  }, [active, entry, expiry, session, userId, users]);

  useEffect(() => {
    if (active && !entry) {
      void loadAdminUserOriginDetails(session, users, expiry, userId);
    }
  }, [active, entry, expiry, session, userId, users]);

  useEffect(() => {
    if (failure) {
      errorContext?.catch(failure);
    }
  }, [errorContext, failure]);

  return {
    get data() {
      if (!active) {
        return undefined;
      }

      if (failure) {
        throw failure;
      }

      if (!entry) {
        throw Promise.resolve().then(() => loadAdminUserOriginDetails(session, users, expiry, userId));
      }

      if (entry.kind === 'pending') {
        throw entry.promise;
      }

      return entry.kind === 'ready' ? entry.origins : undefined;
    },
  };
}
