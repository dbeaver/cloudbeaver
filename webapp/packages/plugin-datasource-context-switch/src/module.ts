/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { ConnectionSchemaManagerService } from './ConnectionSchemaManager/ConnectionSchemaManagerService.js';
import { DatasourceContextSwitchBootstrap } from './ConnectionSchemaManager/DatasourceContextSwitchBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-datasource-context-switch',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(DatasourceContextSwitchBootstrap))
      .addSingleton(DatasourceContextSwitchBootstrap)
      .addSingleton(ConnectionSchemaManagerService);
  },
});
