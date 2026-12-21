/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import { useSessionLocale, useSessionExpiry } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { useContext, useEffect } from 'react';

import { type PermissionInfo, permissionCatalogSnapshot, readPermissionCatalog } from './permissionCatalog.js';

export function usePermissionCatalog(): readonly PermissionInfo[] {
  const session = useEffectSession();
  const sessionExpireService = useSessionExpiry();
  const currentLocale = useSessionLocale();
  const errors = useContext(ErrorContext);
  const { permissions, needsRead, failure } = useAtomValue(permissionCatalogSnapshot);

  useEffect(() => {
    if (session?.active && needsRead && !sessionExpireService.expired) {
      readPermissionCatalog(session, currentLocale(), () => sessionExpireService.expired);
    }
  }, [sessionExpireService, currentLocale, needsRead, session]);

  useEffect(() => {
    if (session?.active && failure && !sessionExpireService.expired) {
      const cause = Cause.squash(failure);
      errors?.catch(
        new LoadingError(
          () => readPermissionCatalog(session, currentLocale(), () => sessionExpireService.expired, failure),
          cause instanceof Error ? cause.message : undefined,
          { cause },
        ),
      );
    }
  }, [errors, sessionExpireService, failure, currentLocale, session]);

  return session?.active ? permissions : [];
}
