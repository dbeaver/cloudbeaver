/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { UserLoadingErrorDialogService } from './UserLoadingErrorDialogService.js';
import { AuthenticationBootstrap } from './AuthenticationBootstrap.js';
import { AuthDialogService } from './Dialog/AuthDialogService.js';
import { AuthenticationService } from './AuthenticationService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-authentication',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(AuthenticationBootstrap))
      .addSingleton(UserLoadingErrorDialogService)
      .addSingleton(AuthenticationBootstrap)
      .addSingleton(AuthDialogService)
      .addSingleton(AuthenticationService);
  },
});
