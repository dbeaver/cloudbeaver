/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';

import { PluginBootstrap } from './PluginBootstrap.js';

class AdministrationSettingsMenuStartup extends Context.Service<AdministrationSettingsMenuStartup, PluginBootstrap>()(
  '@cloudbeaver/plugin-settings-menu-administration/AdministrationSettingsMenuStartup',
) {
  static readonly layer = Layer.sync(AdministrationSettingsMenuStartup, () => new PluginBootstrap());
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-settings-menu-administration',
  effectLayer: AdministrationSettingsMenuStartup.layer,

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(AdministrationSettingsMenuStartup), App));
  },
});
