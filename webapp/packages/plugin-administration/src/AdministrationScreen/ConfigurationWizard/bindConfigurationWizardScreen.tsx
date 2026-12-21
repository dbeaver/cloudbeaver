/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AdministrationItemLookup } from '@cloudbeaver/core-administration';
import { createPlaceholderWithExpiry } from '@cloudbeaver/core-blocks';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import { bindAdministration, type IAdministrationRenderBinding } from '../../Administration/bindAdministration.js';
import { bindWizardStepper } from './bindWizardStepper.js';
import { createConfigurationWizardScreen } from './ConfigurationWizardScreen.js';
import { ShellWizardTopAppBarHeader } from './WizardTopAppBar/ShellWizardTopAppBarHeader.js';
import { createWizardTopAppBar } from './WizardTopAppBar/WizardTopAppBar.js';

export function bindConfigurationWizardScreen(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  binding: IAdministrationRenderBinding,
  wizardItems: AdministrationItemLookup,
): React.FC {
  const BoundWizard = createConfigurationWizardScreen(
    bindAdministration(binding),
    () => wizardItems,
    () => binding.tabStateSource,
    bindWizardStepper(binding.wizardStepAvailability),
    createWizardTopAppBar(() => binding.wizardTopAppBarPlaceholder, createPlaceholderWithExpiry(binding.sessionExpiry), ShellWizardTopAppBarHeader),
  );

  return function ScopedConfigurationWizardScreen(props) {
    return useEffectApplicationSessionOwner() === application ? <BoundWizard {...props} /> : null;
  };
}
