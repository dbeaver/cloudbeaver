/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { type DriverCatalogBootstrap, driverCatalogLoader, toCompatibleDriver } from '@cloudbeaver/core-connections';
import { Bootstrap } from '@cloudbeaver/core-di';

import type { ConnectionFormService } from '../ConnectionFormService.js';
import { getConnectionFormOptionsPart } from '../Options/getConnectionFormOptionsPart.js';
import { isProviderPropertySupported } from './isProviderPropertySupported.js';

const AdvancedSettings = importLazyComponent(() => import('./AdvancedSettings.js').then(m => m.AdvancedSettings));

export class AdvancedSettingsTabService extends Bootstrap {
  constructor(
    private readonly connectionFormService: ConnectionFormService,
    private readonly driverCatalogBootstrap: DriverCatalogBootstrap,
  ) {
    super();
  }

  override register(): void {
    this.connectionFormService.parts.add({
      key: 'advanced_settings',
      name: 'plugin_connections_connection_form_part_advanced',
      title: 'plugin_connections_connection_form_part_advanced',
      icon: '/icons/plugin_connection_bulleted_list.svg',
      order: 9,
      panel: () => AdvancedSettings,
      getLoader: (_, props) => {
        const optionsPart = props?.formState ? getConnectionFormOptionsPart(props.formState) : null;

        return driverCatalogLoader(this.driverCatalogBootstrap, () => optionsPart?.state.driverId, { includeProviderProperties: true });
      },
      isHidden: (_, props) => {
        if (!props) {
          return true;
        }

        if (this.connectionFormService.providerPropertiesContainer.getDisplayed(props).length > 0) {
          return false;
        }

        const optionsPart = getConnectionFormOptionsPart(props.formState);
        const driverId = optionsPart.state.driverId;
        const driver = driverId ? this.driverCatalogBootstrap.query({ driverId, includeProviderProperties: true })?.drivers[0] : undefined;
        const configurationType = optionsPart.state.configurationType;

        if (configurationType === undefined) {
          return true;
        }

        return !driver || !toCompatibleDriver(driver).providerProperties?.some(property => isProviderPropertySupported(property, configurationType));
      },
    });
  }
}
