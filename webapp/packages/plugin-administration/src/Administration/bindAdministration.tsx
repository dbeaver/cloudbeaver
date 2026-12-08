/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useState } from 'react';

import type { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { type useAutoLoad, useAutoLoadWith } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';

import type { WizardStepperSource } from '../AdministrationScreen/ConfigurationWizard/WizardStepper.js';
import type { WizardTopAppBarService } from '../AdministrationScreen/ConfigurationWizard/WizardTopAppBar/WizardTopAppBarService.js';
import {
  Administration,
  type AdministrationItems,
  type AdministrationOptionsPanel,
  type AdministrationTabStateSource,
  type AdministrationView,
  createAdministration,
  type SupportInstructionReader,
} from './Administration.js';
import { createAdministrationCaptureViewContext } from './AdministrationCaptureViewContext.js';
import { createDrawerItem, type WizardStepAvailability } from './DrawerItem.js';
import { createItemContent, type ItemContentSource } from './ItemContent.js';

export interface IAdministrationRenderBinding {
  readonly administrationItems: AdministrationItems;
  readonly itemContent: ItemContentSource;
  readonly tabStateSource: AdministrationTabStateSource & Pick<AdministrationScreenService, 'activeScreen' | 'navigateToItem' | 'navigateTo'>;
  readonly wizardStepAvailability: WizardStepAvailability & WizardStepperSource;
  readonly wizardTopAppBarPlaceholder: WizardTopAppBarService['placeholder'];
  readonly optionsPanel: AdministrationOptionsPanel;
  readonly readView: () => AdministrationView;
  readonly readSupportInstruction: SupportInstructionReader;
  readonly sessionExpiry: Parameters<typeof useAutoLoadWith>[0];
}

export function bindAdministration(provider: IServiceProvider, binding: IAdministrationRenderBinding): typeof Administration {
  const useBoundAutoLoad: typeof useAutoLoad = (...args) => useAutoLoadWith(binding.sessionExpiry, ...args);
  const BoundAdministration = createAdministration(
    () => binding.readSupportInstruction,
    useBoundAutoLoad,
    () => binding.administrationItems,
    createItemContent(() => binding.itemContent),
    () => binding.tabStateSource,
    () => binding.optionsPanel,
    function useBoundAdministrationView() {
      const [view] = useState(binding.readView);

      return view;
    },
    createAdministrationCaptureViewContext(() => binding.tabStateSource.activeScreen),
    createDrawerItem(() => binding.wizardStepAvailability),
  );

  return function ProviderAdministration(props) {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundAdministration {...props} /> : <Administration {...props} />;
  };
}
