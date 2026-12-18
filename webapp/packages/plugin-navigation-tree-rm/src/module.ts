/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';
import { ResourceFoldersService } from './NavNodes/ResourceFoldersService.js';
import { NavTreeRMContextMenuService } from './NavTreeRMContextMenuService.js';
import { NavResourceNodeService } from './NavResourceNodeService.js';
import { NavigationTreeRMBootstrap } from './NavigationTreeRMBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tree-rm',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, NavigationTreeRMBootstrap)
      .addSingleton(ResourceFoldersService)
      .addSingleton(NavTreeRMContextMenuService)
      .addSingleton(NavResourceNodeService);
  },
});
