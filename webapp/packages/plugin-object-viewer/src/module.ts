/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import { resolveObjectViewerTabService } from './Effect/compatibility/objectViewerTabRegistration.js';
import { ObjectViewerTabService } from './ObjectViewerTabService.js';
import { ObjectViewerBootstrap } from './ObjectViewerBootstrap.js';
import { ObjectPropertyTableFooterService } from './ObjectPropertiesPage/ObjectPropertyTable/ObjectPropertyTableFooterService.js';
import { ObjectPropertiesPageService } from './ObjectPropertiesPage/ObjectPropertiesPageService.js';
import { VirtualFolderViewBootstrap } from './ObjectPropertiesPage/NavNodeView/VirtualFolder/VirtualFolderViewBootstrap.js';
import { NavNodeMetadataViewBootstrap } from './ObjectPropertiesPage/NavNodeView/NavNodeMetadata/NavNodeMetadataViewBootstrap.js';
import { DBObjectPageService } from './ObjectPage/DBObjectPageService.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-object-viewer',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection
        .addSingleton(LocaleService)
        .addSingleton(ObjectViewerBootstrap)
        .addSingleton(VirtualFolderViewBootstrap)
        .addSingleton(NavNodeMetadataViewBootstrap);

      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(ObjectViewerBootstrap));
      registerBootstrapSlot(provider => provider.getService(VirtualFolderViewBootstrap));
      registerBootstrapSlot(provider => provider.getService(NavNodeMetadataViewBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, ObjectViewerBootstrap)
        .addSingleton(Bootstrap, VirtualFolderViewBootstrap)
        .addSingleton(Bootstrap, NavNodeMetadataViewBootstrap);
    }

    serviceCollection
      .addSingleton(ObjectViewerTabService, resolveObjectViewerTabService)
      .addSingleton(ObjectPropertyTableFooterService)
      .addSingleton(ObjectPropertiesPageService)
      .addSingleton(
        DBObjectPageService,
        provider => new DBObjectPageService((tab, mutate) => provider.getService(NavigationTabsService).mutateTab(tab, mutate)),
      );
  },
});
