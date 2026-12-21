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
import { DevToolsService } from './DevToolsService.js';

import { Context, Effect, Layer } from 'effect';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductView } from '@cloudbeaver/core-view/module';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { StorageService } from '@cloudbeaver/core-storage';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';

class DevTools extends Context.Service<DevTools>()('cloudbeaver/DevTools', {
  make: Effect.gen(function* acquireDevTools() {
    const { config } = yield* ProductSession;
    const { permissions } = yield* ProductServer;
    const { storage } = yield* ProductAuthentication;
    const { menus, actions } = yield* ProductView;
    const tools = yield* Effect.acquireRelease(
      Effect.sync(() => new DevToolsService(config, storage.storage)),
      owner => Effect.promise(() => owner[Symbol.asyncDispose]()),
    );

    return { tools, bootstrap: new PluginBootstrap(menus, actions, tools, permissions) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-devtools',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const inputs = Context.make(ProductSession, Context.getUnsafe(services, ProductSession)).pipe(
        Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
        Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
        Context.add(ProductView, Context.getUnsafe(services, ProductView)),
      );

      const { tools, bootstrap } = Context.get(registration.acquire(DevTools.layer, inputs), DevTools);
      serviceCollection.addTransient(DevToolsService, value(tools)).addTransient(PluginBootstrap, value(bootstrap));
      registerBootstrapSlot(() => {
        tools.register();
        return bootstrap;
      });
    } else {
      serviceCollection
        .addSingleton(DevToolsService, provider => {
          const tools = new DevToolsService(provider.getService(ServerConfigResource), provider.getService(StorageService));
          tools.register();

          return tools;
        })
        .addSingleton(Bootstrap, PluginBootstrap);
    }
  },
});
