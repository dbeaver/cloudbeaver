/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';
import { NavigationTabsSettingsService } from './NavigationTabs/NavigationTabsSettingsService.js';
import { NavigationTabsService } from './NavigationTabs/NavigationTabsService.js';
import { PluginBootstrap } from './PluginBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tabs',

  configure: serviceCollection => {
    serviceCollection.addSingleton(NavigationTabsSettingsService).addSingleton(NavigationTabsService).addSingleton(Bootstrap, PluginBootstrap);
  },
});
