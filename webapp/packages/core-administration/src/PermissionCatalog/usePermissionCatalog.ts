/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionDataResource, SessionExpireService } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { useContext, useEffect } from 'react';

import { type PermissionInfo, permissionCatalogSnapshot, readPermissionCatalog } from './permissionCatalog.js';

export function usePermissionCatalog(): readonly PermissionInfo[] {
  const session = useEffectSession();
  const sessionExpireService = useService(SessionExpireService);
  const sessionDataResource = useService(SessionDataResource);
  const localizationService = useService(LocalizationService);
  const errors = useContext(ErrorContext);
  const { permissions, needsRead, failure } = useAtomValue(permissionCatalogSnapshot);

  useEffect(() => {
    if (session?.active && needsRead && !sessionExpireService.expired) {
      readPermissionCatalog(session, localizationService.currentLanguage, sessionDataResource, () => sessionExpireService.expired);
    }
  }, [sessionExpireService, sessionDataResource, localizationService, needsRead, session]);

  useEffect(() => {
    if (session?.active && failure && !sessionExpireService.expired) {
      const cause = Cause.squash(failure);
      errors?.catch(
        new LoadingError(
          () => readPermissionCatalog(session, localizationService.currentLanguage, sessionDataResource, () => sessionExpireService.expired, failure),
          cause instanceof Error ? cause.message : undefined,
          { cause },
        ),
      );
    }
  }, [errors, sessionExpireService, sessionDataResource, failure, localizationService, session]);

  return session?.active ? permissions : [];
}
