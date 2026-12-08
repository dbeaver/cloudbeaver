/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AdministrationItemLookup } from '@cloudbeaver/core-administration';
import { createPlaceholderWithExpiry } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';

import { bindAdministration, type IAdministrationRenderBinding } from '../../Administration/bindAdministration.js';
import { bindWizardStepper } from './bindWizardStepper.js';
import { ConfigurationWizardScreen, createConfigurationWizardScreen } from './ConfigurationWizardScreen.js';
import { ShellWizardTopAppBarHeader } from './WizardTopAppBar/ShellWizardTopAppBarHeader.js';
import { createWizardTopAppBar } from './WizardTopAppBar/WizardTopAppBar.js';

export function bindConfigurationWizardScreen(
  provider: IServiceProvider,
  binding: IAdministrationRenderBinding,
  wizardItems: AdministrationItemLookup,
): React.FC {
  const BoundWizard = createConfigurationWizardScreen(
    bindAdministration(provider, binding),
    () => wizardItems,
    () => binding.tabStateSource,
    bindWizardStepper(provider, binding.wizardStepAvailability),
    createWizardTopAppBar(() => binding.wizardTopAppBarPlaceholder, createPlaceholderWithExpiry(binding.sessionExpiry), ShellWizardTopAppBarHeader),
  );

  return function ProviderConfigurationWizardScreen(props) {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundWizard {...props} /> : <ConfigurationWizardScreen {...props} />;
  };
}
