/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization, LocalizationService } from './LocalizationService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-localization',
  effectLayer: Localization.layer,

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, proxy(LocalizationService)).addSingleton(
      LocalizationService,
      factory(app => app.getEffectService(Localization), App),
    );
  },
});
