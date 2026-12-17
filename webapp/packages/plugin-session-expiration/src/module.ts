/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';
import { SessionExpireWarningDialogService } from './SessionExpireWarningDialog/SessionExpireWarningDialogService.js';
import { SessionExpirationBootstrap } from './SessionExpirationBootstrap.js';
import { SessionExpiredDialogService } from './SessionExpireDialog/SessionExpiredDialogService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-session-expiration',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(SessionExpireWarningDialogService)
      .addSingleton(Bootstrap, SessionExpirationBootstrap)
      .addSingleton(SessionExpiredDialogService);
  },
});
