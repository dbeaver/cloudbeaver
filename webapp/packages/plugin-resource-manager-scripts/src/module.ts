/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Dependency, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { IFilesResourceType } from '@cloudbeaver/plugin-navigation-tree-rm';
import { ResourceManagerScriptsSettingsService } from './ResourceManagerScriptsSettingsService.js';
import { ResourceManagerScriptsService } from './ResourceManagerScriptsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-resource-manager-scripts',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(ResourceManagerScriptsSettingsService))
      .addSingleton(IFilesResourceType, proxy(ResourceManagerScriptsSettingsService))
      .addSingleton(ResourceManagerScriptsService)
      .addSingleton(ResourceManagerScriptsSettingsService);
  },
});
