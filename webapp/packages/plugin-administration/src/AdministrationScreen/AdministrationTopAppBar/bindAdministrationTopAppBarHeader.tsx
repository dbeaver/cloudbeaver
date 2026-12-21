/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { useTranslationBinding } from '@cloudbeaver/core-blocks';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { ScreenService } from '@cloudbeaver/core-routing';

import { AdministrationTopAppBarHeader, BoundAdministrationTopAppBarHeader } from './AdministrationTopAppBarHeader.js';

export function bindAdministrationTopAppBarHeader(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  screenService: Pick<ScreenService, 'navigateToRoot'>,
): React.FC {
  return function ScopedAdministrationTopAppBarHeader() {
    const owner = useEffectApplicationSessionOwner();
    const translation = useTranslationBinding();
    const theme = useBoundShellTheme();

    if (owner !== application) {
      return null;
    }

    return translation && theme ? (
      <BoundAdministrationTopAppBarHeader screenService={screenService} translate={translation.source.translate} theme={theme} />
    ) : (
      <AdministrationTopAppBarHeader />
    );
  };
}
