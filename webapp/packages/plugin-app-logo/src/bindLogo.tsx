/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { PermissionsService } from '@cloudbeaver/core-root';
import { useProductMetadata } from '@cloudbeaver/core-root/Effect/react/useProductMetadata.js';
import type { ScreenService } from '@cloudbeaver/core-routing';
import type { VersionService } from '@cloudbeaver/core-version';
import type { HolidaysService } from '@cloudbeaver/plugin-holidays';

import { createLogo } from './Logo.js';
import { ShellAppLogo } from './ShellAppLogo.js';

export function bindLogo(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  permissions: Pick<PermissionsService, 'publicDisabled'>,
  screens: Pick<ScreenService, 'navigateToRoot'>,
  version: Pick<VersionService, 'getProductVersion'>,
  holidays: Pick<HolidaysService, 'holiday'>,
): React.FC {
  const BoundLogo = createLogo({
    useProductInfo: useProductMetadata,
    usePermissions: () => permissions,
    useScreens: () => screens,
    useVersion: short => version.getProductVersion(short),
    useHoliday: () => holidays.holiday,
    LogoView: ShellAppLogo,
  });

  return function AppMetadataLogo() {
    return useEffectApplicationSessionOwner() === application ? <BoundLogo /> : null;
  };
}
