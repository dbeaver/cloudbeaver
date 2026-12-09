/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { AppServiceWorker } from '@cloudbeaver/core-browser';
import { App, Bootstrap, factory, IPreloadService, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';

import { PluginBrowserPreloadingBootstrap } from './PluginBrowserPreloadingBootstrap.js';
import { LocaleService } from './LocaleService.js';

class BrowserStartup extends Context.Service<
  BrowserStartup,
  { readonly locale: LocaleService; readonly preload: Effect.Effect<PluginBrowserPreloadingBootstrap> }
>()('@cloudbeaver/plugin-browser/BrowserStartup') {
  static readonly layer = Layer.effect(
    BrowserStartup,
    Effect.gen(function* makeBrowserStartup() {
      const localization = yield* Localization;
      const worker = yield* AppServiceWorker;
      const scope = yield* Effect.scope;

      return BrowserStartup.of({
        locale: new LocaleService(localization),
        preload: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.map(worker, service => new PluginBrowserPreloadingBootstrap(service)),
            preload => Effect.sync(() => preload.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-browser',
  effectLayer: BrowserStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, AppServiceWorker.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(BrowserStartup).locale, App))
      .addSingleton(IPreloadService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(BrowserStartup).preload), App));
  },
});
