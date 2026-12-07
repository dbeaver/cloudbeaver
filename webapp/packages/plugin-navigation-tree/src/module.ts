/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { NavNodeViewService } from './NodesManager/NavNodeView/NavNodeViewService.js';
import { NavigationTreeSettingsService } from './NavigationTreeSettingsService.js';
import { NavNodeContextMenuService } from './NodesManager/NavNodeContextMenuService.js';
import { TreeSelectionService } from './NavigationTree/ElementsTree/TreeSelectionService.js';
import { NavigationTreeBootstrap } from './NavigationTree/NavigationTreeBootstrap.js';
import { NavigationTreeService } from './NavigationTree/NavigationTreeService.js';
import { ElementsTreeSettingsService } from './NavigationTree/ElementsTree/ElementsTreeTools/NavigationTreeSettings/ElementsTreeSettingsService.js';
import { ElementsTreeToolsMenuService } from './NavigationTree/ElementsTree/ElementsTreeTools/ElementsTreeToolsMenuService.js';
import { ElementsTreeService } from './NavigationTree/ElementsTree/ElementsTreeService.js';
import { TreeToolbarMenuService } from './TreeNew/TreeToolbarMenuService.js';
import { TreeSettingsMenuService } from './TreeNew/TreeSettingsMenuService.js';
import { TreeViewService } from './TreeNew/TreeViewService.js';
import { LocaleService } from './LocaleService.js';
import { NodeDeletionService } from './NodesManager/NodeDeletion/NodeDeletionService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(NavigationTreeBootstrap));
      registerBootstrapSlot(provider => provider.getService(NavNodeContextMenuService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(NavigationTreeBootstrap))
        .addSingleton(Bootstrap, proxy(NavNodeContextMenuService));
    }

    serviceCollection
      .addSingleton(NavNodeViewService)
      .addSingleton(NavigationTreeSettingsService, provider => {
        const service = new NavigationTreeSettingsService(provider.getService(SettingsProviderService), provider.getService(SettingsManagerService));

        try {
          service.register();
        } catch (error) {
          service[Symbol.dispose]();
          throw error;
        }

        return service;
      })
      .addSingleton(NavNodeContextMenuService)
      .addSingleton(NodeDeletionService)
      .addSingleton(TreeSelectionService)
      .addSingleton(NavigationTreeBootstrap)
      .addSingleton(NavigationTreeService)
      .addSingleton(ElementsTreeSettingsService)
      .addSingleton(ElementsTreeToolsMenuService)
      .addSingleton(TreeToolbarMenuService)
      .addSingleton(TreeSettingsMenuService)
      .addSingleton(TreeViewService)
      .addSingleton(ElementsTreeService);
  },
});
