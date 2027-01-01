/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';
import { NavigationTreeFiltersBootstrap } from './NavigationTreeFiltersBootstrap.js';
import { NavPrivateFiltersResource } from './NavPrivateFiltersResource.js';
import { NavSharedFiltersResource } from './NavSharedFiltersResource.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree-filters',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(NavPrivateFiltersResource)
      .addSingleton(NavSharedFiltersResource)
      .addSingleton(Bootstrap, NavigationTreeFiltersBootstrap);
  },
});
