/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, Dependency, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { PluginConnectionsSettingsService } from './PluginConnectionsSettingsService.js';
import { PublicConnectionFormService } from './PublicConnectionForm/PublicConnectionFormService.js';
import { ConnectionsExplorerService } from './NavNodes/ConnectionsExplorerService.js';
import { ConnectionsBootstrap } from './ConnectionsBootstrap.js';
import { ConnectionNavNodeService } from './NavNodes/ConnectionNavNodeService.js';
import { ConnectionFoldersService } from './NavNodes/ConnectionFoldersService.js';
import { ConnectionMenuService } from './ContextMenu/ConnectionMenuService.js';
import { ConnectionOriginInfoTabService } from './ConnectionForm/OriginInfo/ConnectionOriginInfoTabService.js';
import { ConnectionOptionsTabService } from './ConnectionForm/Options/ConnectionOptionsTabService.js';
import { ConnectionDriverPropertiesTabService } from './ConnectionForm/DriverProperties/ConnectionDriverPropertiesTabService.js';
import { ConnectionFormService } from './ConnectionForm/ConnectionFormService.js';
import { ConnectionAuthService } from './ConnectionAuthService.js';
import { AdvancedSettingsTabService } from './ConnectionForm/AdvancedSettings/AdvancedSettingsTabService.js';
import { ConnectionDetailsTabService } from './ConnectionForm/ConnectionDetails/ConnectionDetailsTabService.js';
import { InitializationSettingsTabService } from './ConnectionForm/InitializationSettings/InitializationSettingsTabService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connections',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, ConnectionsBootstrap)
      .addSingleton(Dependency, proxy(ConnectionAuthService))
      .addSingleton(Dependency, proxy(PluginConnectionsSettingsService))
      .addSingleton(Dependency, proxy(ConnectionNavNodeService))
      .addSingleton(ConnectionAuthService)
      .addSingleton(PluginConnectionsSettingsService)
      .addSingleton(PublicConnectionFormService)
      .addSingleton(ConnectionsExplorerService)
      .addSingleton(ConnectionNavNodeService)
      .addSingleton(ConnectionFoldersService)
      .addSingleton(ConnectionMenuService)
      .addSingleton(ConnectionOriginInfoTabService)
      .addSingleton(ConnectionOptionsTabService)
      .addSingleton(ConnectionDetailsTabService)
      .addSingleton(AdvancedSettingsTabService)
      .addSingleton(InitializationSettingsTabService)
      .addSingleton(ConnectionDriverPropertiesTabService)
      .addSingleton(ConnectionFormService);
  },
});
