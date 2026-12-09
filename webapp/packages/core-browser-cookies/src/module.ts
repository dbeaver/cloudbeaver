/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { browserPreferencesLayer } from '@cloudbeaver/core-browser-settings/module';
import { App, factory, ModuleRegistry } from '@cloudbeaver/core-di';

import { BrowserCookies, CookiesService } from './CookiesService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-browser-cookies',
  effectLayer: BrowserCookies.layer.pipe(Layer.provide(browserPreferencesLayer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(CookiesService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(BrowserCookies)), App));
  },
});
