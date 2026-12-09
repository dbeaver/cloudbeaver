/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { AdministrationTopAppBar, WizardTopAppBar } from '@cloudbeaver/plugin-administration';

import { AppLogoAdministrationPluginBootstrap } from './PluginBootstrap.js';

class AdministrationLogoStartup extends Context.Service<AdministrationLogoStartup, AppLogoAdministrationPluginBootstrap>()(
  '@cloudbeaver/plugin-app-logo-administration/AdministrationLogoStartup',
) {
  static readonly layer = Layer.effect(
    AdministrationLogoStartup,
    Effect.gen(function* () {
      const topBar = yield* AdministrationTopAppBar;
      const wizardTopBar = yield* WizardTopAppBar;
      return new AppLogoAdministrationPluginBootstrap(topBar, wizardTopBar);
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-app-logo-administration',
  effectLayer: AdministrationLogoStartup.layer.pipe(Layer.provide(Layer.merge(AdministrationTopAppBar.layer, WizardTopAppBar.layer))),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectService(AdministrationLogoStartup), App));
  },
});
