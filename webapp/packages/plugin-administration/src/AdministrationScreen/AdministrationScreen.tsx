/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationPageSkeleton, AdministrationSpinnerScope } from '@cloudbeaver/core-administration/loading';
import { observer } from 'mobx-react-lite';
import { useCallback } from 'react';

import { AdministrationItemService, AdministrationScreenService } from '@cloudbeaver/core-administration';
import { Loader, usePermission } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { EAdminPermission } from '@cloudbeaver/core-root';
import type { ScreenComponent } from '@cloudbeaver/core-routing';

import { Administration } from '../Administration/Administration.js';
import { AdministrationScreenSkeleton } from './AdministrationScreenSkeleton.js';
import { AdministrationTopAppBar } from './AdministrationTopAppBar/AdministrationTopAppBar.js';
import type { IAdministrationScreenParams } from './IAdministrationScreenParams.js';

export const AdministrationScreen: ScreenComponent<IAdministrationScreenParams> = observer(function AdministrationScreen({ item }) {
  const administrationScreenService = useService(AdministrationScreenService);
  const administrationItemService = useService(AdministrationItemService);

  const handleSelect = useCallback((item: string) => administrationScreenService.navigateToItem(item), [administrationScreenService]);

  const accessProvided = usePermission(EAdminPermission.admin);
  const activeScreen = administrationScreenService.activeScreen;
  const loadingItem = accessProvided ? (activeScreen?.item ?? item ?? administrationItemService.getDefaultItem(false)) : null;
  const loadingSlot = loadingItem ? administrationItemService.getItem(loadingItem, false)?.getLoadingSlot?.() : undefined;
  const pageLoading = loadingSlot ?? <AdministrationPageSkeleton />;

  return (
    <AdministrationSpinnerScope>
      <div className="tw:contents" data-app-loading-ready={!accessProvided || !loadingSlot ? true : undefined}>
        <AdministrationTopAppBar />
        {accessProvided && (
          <Loader fallback={<AdministrationScreenSkeleton contentSlot={pageLoading} />} suspense>
            <Administration configurationWizard={false} activeScreen={activeScreen} loadingSlot={pageLoading} onItemSelect={handleSelect} />
          </Loader>
        )}
      </div>
    </AdministrationSpinnerScope>
  );
});
