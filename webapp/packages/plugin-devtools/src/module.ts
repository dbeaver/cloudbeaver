/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, factory, LegacyServices, ModuleRegistry } from '@cloudbeaver/core-di';
import type { CachedResource } from '@cloudbeaver/core-resource';
import { ApplicationPermissions, ServerConfiguration } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { AppStorage } from '@cloudbeaver/core-storage';
import { appStorageLayer } from '@cloudbeaver/core-storage/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { PluginBootstrap } from './PluginBootstrap.js';
import { DevToolsService } from './DevToolsService.js';

class DevToolsSettings extends Context.Service<DevToolsSettings, Effect.Effect<DevToolsService>>()('@cloudbeaver/plugin-devtools/DevToolsSettings') {
  static readonly layer = Layer.effect(
    DevToolsSettings,
    Effect.gen(function* makeDevToolsSettings() {
      const config = yield* ServerConfiguration;
      const storage = yield* AppStorage;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.map(storage.service, service => new DevToolsService(config, service)),
          settings => Effect.sync(() => settings.releaseListeners()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

class DevToolsStartup extends Context.Service<DevToolsStartup, Effect.Effect<PluginBootstrap>>()('@cloudbeaver/plugin-devtools/DevToolsStartup') {
  static readonly layer = Layer.effect(
    DevToolsStartup,
    Effect.gen(function* makeDevToolsStartup() {
      const legacy = yield* LegacyServices;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const settings = yield* DevToolsSettings;
      const permissions = yield* ApplicationPermissions;

      return yield* Effect.cached(Effect.map(settings, service => new PluginBootstrap(
        // Existing resource menu items carry class tokens, not Effect service keys.
        resource => legacy.getService<CachedResource<any, any, any, any, any>>(resource).markOutdated(undefined),
        menus,
        actions,
        service,
        permissions.legacy,
      )));
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-devtools',
  effectLayer: DevToolsStartup.layer.pipe(
    Layer.provideMerge(DevToolsSettings.layer),
    Layer.provide(Layer.mergeAll(coreRootLayer, appStorageLayer, actionsAndMenusLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(DevToolsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DevToolsSettings)), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DevToolsStartup)), App));
  },
});
