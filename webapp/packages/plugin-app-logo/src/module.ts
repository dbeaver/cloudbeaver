/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { TopNavigation } from '@cloudbeaver/plugin-top-app-bar';

import { AppLogoPluginBootstrap } from './PluginBootstrap.js';

class AppLogoStartup extends Context.Service<AppLogoStartup, AppLogoPluginBootstrap>()('@cloudbeaver/plugin-app-logo/AppLogoStartup') {
  static readonly layer = Layer.effect(AppLogoStartup, Effect.map(TopNavigation, navigation => new AppLogoPluginBootstrap(navigation)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-app-logo',
  effectLayer: AppLogoStartup.layer.pipe(Layer.provide(TopNavigation.layer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(AppLogoStartup), App));
  },
});
