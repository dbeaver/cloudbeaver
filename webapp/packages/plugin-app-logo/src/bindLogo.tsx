/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { PermissionsService } from '@cloudbeaver/core-root';
import {
  type ProductMetadataExpirySource,
  type ProductMetadataReader,
  useProductMetadataWith,
} from '@cloudbeaver/core-root/Effect/react/useProductMetadata.js';
import type { ScreenService } from '@cloudbeaver/core-routing';
import { useAppVersion, VersionService } from '@cloudbeaver/core-version';
import { HolidaysService } from '@cloudbeaver/plugin-holidays';

import { createLogo, Logo } from './Logo.js';
import { ShellAppLogo } from './ShellAppLogo.js';

export function bindLogo(
  provider: IServiceProvider,
  expiry: ProductMetadataExpirySource,
  access: ProductMetadataReader,
  permissions: Pick<PermissionsService, 'publicDisabled'>,
  screens: Pick<ScreenService, 'navigateToRoot'>,
  isCurrent: () => boolean,
): React.FC {
  const current = isCurrent();
  const version = current ? provider.getService(VersionService) : undefined;
  const holidays = current ? provider.getService(HolidaysService) : undefined;
  const BoundLogo = createLogo({
    useProductInfo: () => useProductMetadataWith(access, expiry),
    usePermissions: () => permissions,
    useScreens: () => screens,
    useVersion: version ? short => version.getProductVersion(short) : useAppVersion,
    useHoliday: holidays ? () => holidays.holiday : undefined,
    LogoView: ShellAppLogo,
  });

  return function AppMetadataLogo() {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundLogo /> : <Logo />;
  };
}
