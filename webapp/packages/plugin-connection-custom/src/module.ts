/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ConnectionsManagerService } from '@cloudbeaver/core-connections';
import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { ActionService, MenuService } from '@cloudbeaver/core-view';
import { PublicConnectionFormService } from '@cloudbeaver/plugin-connections';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import { TreeSelectionService } from '@cloudbeaver/plugin-navigation-tree';
import { LocaleService } from './LocaleService.js';
import { CustomConnectionSettingsService } from './CustomConnectionSettingsService.js';
import { CustomConnectionPluginBootstrap } from './CustomConnectionPluginBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-custom',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(CustomConnectionPluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, proxy(CustomConnectionPluginBootstrap)).addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection
      .addSingleton(
        CustomConnectionPluginBootstrap,
        provider =>
          new CustomConnectionPluginBootstrap(
            provider.getService(CommonDialogService),
            provider.getService(ProjectInfoResource),
            provider.getService(MenuService),
            provider.getService(ActionService),
            provider.getService(ConnectionsManagerService),
            provider.getService(CustomConnectionSettingsService),
            provider.getService(TreeSelectionService),
            provider.getService(NavigationTabsService),
            provider.getService(NavTreeResource),
            () => ({
              notificationService: provider.getService(NotificationService),
              publicConnectionFormService: provider.getService(PublicConnectionFormService),
            }),
          ),
      )
      .addSingleton(CustomConnectionSettingsService, provider => {
        const service = new CustomConnectionSettingsService(
          provider.getService(SettingsProviderService),
          provider.getService(SettingsManagerService),
        );

        try {
          service.register();
        } catch (error) {
          service[Symbol.dispose]();
          throw error;
        }

        return service;
      });
  },
});
