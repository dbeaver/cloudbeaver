/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { AdministrationTopAppBar } from '@cloudbeaver/plugin-administration';

import { HolidayAdministrationBootstrap } from './PluginBootstrap.js';

class AdministrationHolidaysStartup extends Context.Service<AdministrationHolidaysStartup, HolidayAdministrationBootstrap>()(
  '@cloudbeaver/plugin-holidays-administration/AdministrationHolidaysStartup',
) {
  static readonly layer = Layer.effect(AdministrationHolidaysStartup, Effect.map(AdministrationTopAppBar, topBar => new HolidayAdministrationBootstrap(topBar)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-holidays-administration',
  effectLayer: AdministrationHolidaysStartup.layer.pipe(Layer.provide(AdministrationTopAppBar.layer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(AdministrationHolidaysStartup), App));
  },
});
