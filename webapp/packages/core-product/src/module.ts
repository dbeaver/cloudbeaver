/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { App, factory, ModuleRegistry } from '@cloudbeaver/core-di';

import { ProductSettings, ProductSettingsService } from './ProductSettingsService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-product',
  effectLayer: ProductSettings.layer,

  configure: serviceCollection => {
    serviceCollection.addSingleton(ProductSettingsService, factory(app => app.getEffectService(ProductSettings), App));
  },
});
