/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { App, factory, ModuleRegistry } from '@cloudbeaver/core-di';

import { CommonDialogs, CommonDialogService } from './CommonDialog/CommonDialogService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-dialogs',
  effectLayer: CommonDialogs.layer,

  configure: serviceCollection => {
    serviceCollection.addSingleton(CommonDialogService, factory(app => app.getEffectService(CommonDialogs), App));
  },
});
