/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { PluginBootstrap } from './PluginBootstrap.js';

class SettingsMenuStartup extends Context.Service<SettingsMenuStartup, PluginBootstrap>()('@cloudbeaver/plugin-settings-menu/SettingsMenuStartup') {
  static readonly layer = Layer.effect(SettingsMenuStartup, Effect.map(Menus, menus => new PluginBootstrap(menus)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-settings-menu',
  effectLayer: SettingsMenuStartup.layer.pipe(Layer.provide(actionsAndMenusLayer)),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(SettingsMenuStartup), App));
  },
});
