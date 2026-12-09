/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { AppScreenAreas } from '@cloudbeaver/core-app';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';

import { TopNavigation, TopNavService } from './TopNavBar/TopNavService.js';
import { PluginBootstrap } from './PluginBootstrap.js';

class TopAppBarStartup extends Context.Service<TopAppBarStartup, PluginBootstrap>()('@cloudbeaver/plugin-top-app-bar/TopAppBarStartup') {
  static readonly layer = Layer.effect(TopAppBarStartup, Effect.map(AppScreenAreas, areas => new PluginBootstrap(areas)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-top-app-bar',
  effectLayer: Layer.merge(TopNavigation.layer, TopAppBarStartup.layer.pipe(Layer.provide(AppScreenAreas.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(TopAppBarStartup), App))
      .addSingleton(TopNavService, factory(app => app.getEffectService(TopNavigation), App));
  },
});
