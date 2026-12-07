/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext, useEffect, useMemo } from 'react';

import { UsersResource } from '@cloudbeaver/core-authentication';
import {
  type AdminUserGrantedTeams,
  adminUserGrantedTeamsSnapshot,
  loadAdminUserGrantedTeams,
} from '@cloudbeaver/core-authentication/Effect/state/adminUserGrantedTeams.js';
import { ErrorContext, useResourceTracker } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { EAdminPermission, SessionExpireService, SessionPermissionsResource } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';

export function useAdminUserGrantedTeams(userId: string | null, selected: boolean): { readonly data: AdminUserGrantedTeams | undefined } {
  const session = useEffectSession();
  const sessionExpireService = useService(SessionExpireService);
  const usersResource = useService(UsersResource);
  const sessionPermissionsResource = useService(SessionPermissionsResource);
  useResourceTracker(usersResource, userId);
  const { available, entry } = useAtomValue(adminUserGrantedTeamsSnapshot(userId));
  const errorContext = useContext(ErrorContext);
  const active = session?.active === true && !sessionExpireService.expired && available && userId !== null;
  const failure = useMemo(() => {
    if (!active || entry?.kind !== 'failed') {
      return null;
    }

    return new LoadingError(
      () => {
        void loadAdminUserGrantedTeams(session, usersResource, sessionPermissionsResource, sessionExpireService, userId, entry);
      },
      entry.cause instanceof Error ? entry.cause.message : undefined,
      { cause: entry.cause },
    );
  }, [active, entry, sessionExpireService, sessionPermissionsResource, session, userId, usersResource]);

  useEffect(() => {
    if (active && selected && !entry) {
      void loadAdminUserGrantedTeams(session, usersResource, sessionPermissionsResource, sessionExpireService, userId);
    }
  }, [active, entry, sessionExpireService, sessionPermissionsResource, selected, session, userId, usersResource]);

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

      if (!entry && selected) {
        throw Promise.resolve().then(() =>
          loadAdminUserGrantedTeams(session, usersResource, sessionPermissionsResource, sessionExpireService, userId),
        );
      }

      if (entry?.kind === 'pending') {
        throw entry.promise;
      }

      if (
        entry?.kind === 'ready' &&
        entry.owner === usersResource.get(userId) &&
        !usersResource.isOutdated(userId) &&
        sessionPermissionsResource.hasSettled(EAdminPermission.admin)
      ) {
        return entry.grants;
      }

      return undefined;
    },
  };
}
