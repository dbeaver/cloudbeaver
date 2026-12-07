/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { AppLogo } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { PermissionsService } from '@cloudbeaver/core-root';
import { useProductMetadata } from '@cloudbeaver/core-root/Effect/react/useProductMetadata.js';
import { ScreenService } from '@cloudbeaver/core-routing';
import { useAppVersion } from '@cloudbeaver/core-version';
import { HolidaysService } from '@cloudbeaver/plugin-holidays';

export function createLogo({
  useProductInfo,
  usePermissions,
  useScreens,
  useVersion,
  useHoliday = useLogoHoliday,
  LogoView = AppLogo,
}: {
  useProductInfo: typeof useProductMetadata;
  usePermissions: () => Pick<PermissionsService, 'publicDisabled'>;
  useScreens: () => Pick<ScreenService, 'navigateToRoot'>;
  useVersion: typeof useAppVersion;
  useHoliday?: typeof useLogoHoliday;
  LogoView?: typeof AppLogo;
}): React.FC {
  return observer(function Logo() {
    const readProductInfo = useProductInfo();
    const screenService = useScreens();
    const permissionsService = usePermissions();
    const { backendVersion, frontendVersion } = useVersion(true);
    const holiday = useHoliday();

    const isSameVersion = backendVersion === frontendVersion;

    const productName = readProductInfo()?.name || 'CloudBeaver';
    const backendVersionTitle = `${productName} ver. ${backendVersion}`;
    const commonVersionTitle = `${productName} ver. ${frontendVersion}(${backendVersion})`;

    const title = isSameVersion ? backendVersionTitle : commonVersionTitle;

    return (
      <LogoView title={title} iconSrc={holiday?.logoSrc} onClick={permissionsService.publicDisabled ? undefined : screenService.navigateToRoot} />
    );
  });
}

function useLogoHoliday(): HolidaysService['holiday'] {
  return useService(HolidaysService).holiday;
}

export const Logo = createLogo({
  useProductInfo: useProductMetadata,
  usePermissions: () => useService(PermissionsService),
  useScreens: () => useService(ScreenService),
  useVersion: useAppVersion,
});
