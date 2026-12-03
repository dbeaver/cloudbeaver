/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { Suspense } from 'react';

import { type AdministrationItemDrawerProps, ConfigurationWizardService, filterOnlyActive } from '@cloudbeaver/core-administration';
import { AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { useService } from '@cloudbeaver/core-di';

export const DrawerItem = observer<AdministrationItemDrawerProps>(function DrawerItem({ item, onSelect, configurationWizard, disabled }) {
  const configurationWizardService = useService(ConfigurationWizardService);
  const Component = item.getDrawerComponent();

  if (configurationWizard) {
    disabled = !configurationWizardService.isStepAvailable(item.name);
  }

  const onlyActive = filterOnlyActive(configurationWizard)(item) ? false : disabled;

  const drawerItem = <Component item={item} configurationWizard={configurationWizard} disabled={onlyActive} onSelect={onSelect} />;

  if (configurationWizard) {
    return drawerItem;
  }

  return <Suspense fallback={<AdministrationSkeleton className="tw:h-8 tw:w-full tw:shrink-0" />}>{drawerItem}</Suspense>;
});
