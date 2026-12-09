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

import { PluginBootstrap } from './PluginBootstrap.js';

class AdministrationProfileStartup extends Context.Service<AdministrationProfileStartup, PluginBootstrap>()(
  '@cloudbeaver/plugin-user-profile-administration/AdministrationProfileStartup',
) {
  static readonly layer = Layer.effect(AdministrationProfileStartup, Effect.map(AdministrationTopAppBar, topBar => new PluginBootstrap(topBar)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-user-profile-administration',
  effectLayer: AdministrationProfileStartup.layer.pipe(Layer.provide(AdministrationTopAppBar.layer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(AdministrationProfileStartup), App));
  },
});
