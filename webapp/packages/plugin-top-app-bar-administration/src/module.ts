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

class AdministrationNavigationStartup extends Context.Service<AdministrationNavigationStartup, PluginBootstrap>()(
  '@cloudbeaver/plugin-top-app-bar-administration/AdministrationNavigationStartup',
) {
  static readonly layer = Layer.effect(AdministrationNavigationStartup, Effect.map(AdministrationTopAppBar, topBar => new PluginBootstrap(topBar)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-top-app-bar-administration',
  effectLayer: AdministrationNavigationStartup.layer.pipe(Layer.provide(AdministrationTopAppBar.layer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(AdministrationNavigationStartup), App));
  },
});
