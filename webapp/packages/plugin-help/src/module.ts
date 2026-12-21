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
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './LocaleService.js';

import { Context, Effect, Layer } from 'effect';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductView } from '@cloudbeaver/core-view/module';
import { acquireApplicationScreen } from '@cloudbeaver/core-app/module';
import { ApplicationDialogs } from '@cloudbeaver/core-dialogs/module';
import { ProductEvents } from '@cloudbeaver/core-events/module';
import { ProductRouting } from '@cloudbeaver/core-routing/module';
import { acquireNavigationTabs } from '@cloudbeaver/plugin-navigation-tabs/module';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-help',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);
    const app = acquireApplicationScreen(services);
    const tabs = acquireNavigationTabs(services);

    if (registerBootstrapSlot && services && registration && app && tabs) {
      const { menus, actions } = Context.getUnsafe(services, ProductView);
      const { screens } = Context.getUnsafe(services, ProductRouting);
      const { notifications } = Context.getUnsafe(services, ProductEvents);
      const dialogs = Context.getUnsafe(services, ApplicationDialogs);
      const { storage } = Context.getUnsafe(services, ProductAuthentication);
      const bootstrap = new PluginBootstrap(menus, screens, actions, dialogs, notifications, storage.browser.save, tabs, app.skip);
      registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => bootstrap[Symbol.dispose]()))), Context.empty());
      serviceCollection.addTransient(PluginBootstrap, value(bootstrap));
      registerBootstrapSlot(() => bootstrap);
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap).addSingleton(Bootstrap, registerLocale);
    }
  },
});
