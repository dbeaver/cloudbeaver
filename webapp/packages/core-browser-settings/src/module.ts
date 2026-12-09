/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';

import { BrowserPreferences, BrowserSettingsService } from './BrowserSettingsService.js';
import { BrowserSettingsLocale } from './LocaleService.js';

export const browserPreferencesLayer = BrowserPreferences.layer.pipe(Layer.provide(settingsServicesLayer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-browser-settings',
  effectLayer: Layer.merge(browserPreferencesLayer, BrowserSettingsLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(BrowserSettingsLocale), App))
      .addSingleton(Dependency, proxy(BrowserSettingsService))
      .addSingleton(BrowserSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(BrowserPreferences)), App));
  },
});
