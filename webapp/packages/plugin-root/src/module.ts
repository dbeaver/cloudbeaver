/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';
import { RootBootstrap } from './RootBootstrap.js';
import { ServerNodeChangedDialogService } from './ServerNodeChangedDialog/ServerNodeChangedDialogService.js';
import { NetworkStateNotificationService } from './NetworkStateNotification/NetworkStateNotificationService.js';
import { DataSynchronizationResolverService } from './DataSynchronization/DataSynchronizationResolverService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-root',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(DataSynchronizationResolverService)
      .addSingleton(Bootstrap, RootBootstrap)
      .addSingleton(ServerNodeChangedDialogService)
      .addSingleton(NetworkStateNotificationService);
  },
});
