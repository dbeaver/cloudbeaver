/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useCallback } from 'react';

import { AdministrationItemService, AdministrationScreenService } from '@cloudbeaver/core-administration';
import { Translate, usePermission } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { EAdminPermission } from '@cloudbeaver/core-root';

import { Administration } from '../../Administration/Administration.js';
import { WizardStepper } from './WizardStepper.js';
import { WizardTopAppBar } from './WizardTopAppBar/WizardTopAppBar.js';

function useLegacyWizardItems(): Pick<AdministrationItemService, 'getItem'> {
  return useService(AdministrationItemService);
}

function useLegacyWizardScreen(): Pick<AdministrationScreenService, 'activeScreen' | 'navigateTo'> {
  return useService(AdministrationScreenService);
}

export function createConfigurationWizardScreen(
  AdministrationView: typeof Administration,
  useItems = useLegacyWizardItems,
  useScreen = useLegacyWizardScreen,
  Stepper: typeof WizardStepper = WizardStepper,
  TopBar: typeof WizardTopAppBar = WizardTopAppBar,
): React.FC {
  return observer(function ConfigurationWizardScreen() {
    const administrationItemService = useItems();
    const administrationScreenService = useScreen();

    const handleSelect = useCallback(
      (item: string) => {
        const route = administrationItemService.getItem(item, true)?.configurationWizardOptions?.defaultRoute;
        administrationScreenService.navigateTo(item, route);
      },
      [administrationItemService, administrationScreenService],
    );

    if (!usePermission(EAdminPermission.admin)) {
      return <Translate token="root_permission_denied" />;
    }

    return (
      <>
        <TopBar />
        <AdministrationView activeScreen={administrationScreenService.activeScreen} configurationWizard onItemSelect={handleSelect}>
          <Stepper />
        </AdministrationView>
      </>
    );
  });
}

export const ConfigurationWizardScreen = createConfigurationWizardScreen(Administration);
