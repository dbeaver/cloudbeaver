/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ServerLocalizationService } from './ServerLocalizationService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-server-localization',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(ServerLocalizationService);
      registerBootstrapSlot(provider => provider.getService(ServerLocalizationService));
    } else {
      serviceCollection.addSingleton(Bootstrap, ServerLocalizationService);
    }
  },
});
