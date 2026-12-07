/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { type AdministrationItemDrawerProps, ConfigurationWizardService, filterOnlyActive } from '@cloudbeaver/core-administration';
import { useService } from '@cloudbeaver/core-di';

export type WizardStepAvailability = Pick<ConfigurationWizardService, 'isStepAvailable'>;

export function createDrawerItem(useWizardAvailability: () => WizardStepAvailability): React.FC<AdministrationItemDrawerProps> {
  return observer<AdministrationItemDrawerProps>(function DrawerItem({ item, onSelect, configurationWizard, disabled }) {
    const configurationWizardService = useWizardAvailability();
    const Component = item.getDrawerComponent();

    if (configurationWizard) {
      disabled = !configurationWizardService.isStepAvailable(item.name);
    }

    const onlyActive = filterOnlyActive(configurationWizard)(item) ? false : disabled;

    return <Component item={item} configurationWizard={configurationWizard} disabled={onlyActive} onSelect={onSelect} />;
  });
}

export const DrawerItem = createDrawerItem(function useLegacyWizardAvailability() {
  return useService(ConfigurationWizardService);
});
