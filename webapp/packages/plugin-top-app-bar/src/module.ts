/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { acquireApplicationScreen } from '@cloudbeaver/core-app/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { productUI } from '@cloudbeaver/core-ui/module';
import { Context, Layer } from 'effect';

import { TopNavService } from './TopNavBar/TopNavService.js';
import { PluginBootstrap } from './PluginBootstrap.js';

export class TopNavigation extends Context.Service<TopNavigation, TopNavService>()('cloudbeaver/TopNavigation') {
  static readonly layer = Layer.sync(this, () => new TopNavService());
}

export function acquireTopNavigation(services?: ApplicationServices): TopNavService | undefined {
  const ui = productUI(services);
  return ui && Context.get(ui.registration.acquire(TopNavigation.layer, Context.empty()), TopNavigation);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-top-app-bar',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const navigation = acquireTopNavigation(services);
    const app = acquireApplicationScreen(services);

    if (registerBootstrapSlot && navigation && app && services) {
      const { application, expiry } = Context.getUnsafe(services, ProductSession);
      const bootstrap = new PluginBootstrap(app.screen);
      serviceCollection.addTransient(TopNavService, value(navigation));
      registerBootstrapSlot(() => ({
        register: () => bootstrap.registerWithTopNavBar(application, navigation.placeholder, expiry),
        load: () => bootstrap.load(),
      }));
    } else {
      serviceCollection.addSingleton(TopNavService).addSingleton(Bootstrap, PluginBootstrap);
    }
  },
});
