/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { coreRootLayer } from '@cloudbeaver/core-root/module';

import { NetworkHandlerResource, NetworkHandlers } from './NetworkHandlerResource.js';
import { LocaleService } from './LocaleService.js';

export const networkHandlersLayer = NetworkHandlers.layer.pipe(Layer.provide(Layer.merge(coreRootLayer, notificationsLayer)));

class NetworkHandlersLocale extends Context.Service<NetworkHandlersLocale, LocaleService>()('@cloudbeaver/plugin-network-handlers/NetworkHandlersLocale') {
  static readonly layer = Layer.effect(NetworkHandlersLocale, Effect.map(Localization, localization => new LocaleService(localization)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-network-handlers',
  effectLayer: Layer.merge(networkHandlersLayer, NetworkHandlersLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(NetworkHandlerResource))
      .addSingleton(NetworkHandlerResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NetworkHandlers)), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(NetworkHandlersLocale), App));
  },
});
