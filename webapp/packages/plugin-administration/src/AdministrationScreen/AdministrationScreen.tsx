/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationSpinnerScope } from '@cloudbeaver/core-administration/loading';
import { observer } from 'mobx-react-lite';
import { useCallback } from 'react';

import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { Loader, usePermission } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { EAdminPermission } from '@cloudbeaver/core-root';
import type { ScreenComponent } from '@cloudbeaver/core-routing';

import { Administration } from '../Administration/Administration.js';
import { ADMINISTRATION_SERVER_CONFIGURATION_ITEM } from '../ConfigurationWizard/ServerConfiguration/ADMINISTRATION_SERVER_CONFIGURATION_ITEM.js';
import { ServerConfigurationPageSkeleton } from '../ConfigurationWizard/ServerConfiguration/ServerConfigurationPageSkeleton.js';
import { AdministrationScreenSkeleton } from './AdministrationScreenSkeleton.js';
import { AdministrationTopAppBar } from './AdministrationTopAppBar/AdministrationTopAppBar.js';
import type { IAdministrationScreenParams } from './IAdministrationScreenParams.js';

export const AdministrationScreen: ScreenComponent<IAdministrationScreenParams> = observer(function AdministrationScreen({ item }) {
  const administrationScreenService = useService(AdministrationScreenService);

  const handleSelect = useCallback((item: string) => administrationScreenService.navigateToItem(item), [administrationScreenService]);

  const accessProvided = usePermission(EAdminPermission.admin);
  const activeScreen = administrationScreenService.activeScreen;
  const loadingItem = activeScreen?.item ?? item ?? ADMINISTRATION_SERVER_CONFIGURATION_ITEM;
  const serverConfiguration = loadingItem === ADMINISTRATION_SERVER_CONFIGURATION_ITEM;

  return (
    <AdministrationSpinnerScope>
      <div className="tw:contents" data-app-loading-ready={!accessProvided || !serverConfiguration ? true : undefined}>
        <AdministrationTopAppBar />
        {accessProvided && (
          <Loader
            fallback={<AdministrationScreenSkeleton contentSlot={serverConfiguration ? <ServerConfigurationPageSkeleton /> : undefined} />}
            suspense
          >
            <Administration configurationWizard={false} activeScreen={activeScreen} onItemSelect={handleSelect} />
          </Loader>
        )}
      </div>
    </AdministrationSpinnerScope>
  );
});
