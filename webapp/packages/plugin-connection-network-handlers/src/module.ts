/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { ServerConfigurationFeatureGroups } from '@cloudbeaver/core-administration';
import { DatabaseDrivers } from '@cloudbeaver/core-connections';
import { connectionInfoLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ConnectionForms, connectionFormsLayer } from '@cloudbeaver/plugin-connections/module';
import { NetworkHandlers } from '@cloudbeaver/plugin-network-handlers';
import { networkHandlersLayer } from '@cloudbeaver/plugin-network-handlers/module';

import { LocaleService } from './LocaleService.js';
import { ConnectionSSHTabService } from './SSH/ConnectionSSHTabService.js';
import { ConnectionSSLTabService } from './SSL/ConnectionSSLTabService.js';

class ConnectionNetworkTabs extends Context.Service<ConnectionNetworkTabs, {
  readonly locale: LocaleService;
  readonly ssh: Effect.Effect<ConnectionSSHTabService>;
  readonly ssl: Effect.Effect<ConnectionSSLTabService>;
}>()('@cloudbeaver/plugin-connection-network-handlers/ConnectionNetworkTabs') {
  static readonly layer = Layer.effect(
    ConnectionNetworkTabs,
    Effect.gen(function* makeConnectionNetworkTabs() {
      const localization = yield* Localization;
      const drivers = yield* DatabaseDrivers;
      const forms = yield* ConnectionForms;
      const features = yield* ServerConfigurationFeatureGroups;
      const networkHandlers = yield* NetworkHandlers;

      return ConnectionNetworkTabs.of({
        locale: new LocaleService(localization),
        ssh: yield* Effect.cached(Effect.gen(function* makeSshTab() {
          const driverCatalog = yield* drivers.resource;
          const form = yield* forms;
          return new ConnectionSSHTabService(driverCatalog, form, features);
        })),
        ssl: yield* Effect.cached(Effect.gen(function* makeSslTab() {
          const driverCatalog = yield* drivers.resource;
          const handlers = yield* networkHandlers;
          const form = yield* forms;
          return new ConnectionSSLTabService(driverCatalog, handlers, form);
        })),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-network-handlers',
  effectLayer: ConnectionNetworkTabs.layer.pipe(
    Layer.provide(Layer.mergeAll(Localization.layer, connectionInfoLayer, connectionFormsLayer, ServerConfigurationFeatureGroups.layer, networkHandlersLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionNetworkTabs).locale, App))
      .addSingleton(Bootstrap, proxy(ConnectionSSHTabService))
      .addSingleton(Bootstrap, proxy(ConnectionSSLTabService))
      .addSingleton(ConnectionSSHTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionNetworkTabs).ssh), App))
      .addSingleton(ConnectionSSLTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionNetworkTabs).ssl), App));
  },
});
