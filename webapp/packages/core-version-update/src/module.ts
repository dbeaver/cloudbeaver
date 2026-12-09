/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ProductVersions, VersionCatalog } from '@cloudbeaver/core-version';
import { versionServicesLayer } from '@cloudbeaver/core-version/module';

import { VersionUpdateLocaleService } from './LocaleService.js';
import { VersionUpdateService } from './VersionUpdateService.js';

export class VersionUpdates extends Context.Service<VersionUpdates, Effect.Effect<VersionUpdateService>>()('@cloudbeaver/core-version-update/VersionUpdates') {
  static readonly layer = Layer.effect(
    VersionUpdates,
    Effect.gen(function* makeVersionUpdates() {
      const versions = yield* ProductVersions;
      const catalog = yield* VersionCatalog;

      return yield* Effect.cached(Effect.map(catalog, resource => new VersionUpdateService(versions, resource)));
    }),
  );
}

export const versionUpdatesLayer = VersionUpdates.layer.pipe(Layer.provide(versionServicesLayer));

class VersionUpdateLocale extends Context.Service<VersionUpdateLocale, VersionUpdateLocaleService>()('@cloudbeaver/core-version-update/VersionUpdateLocale') {
  static readonly layer = Layer.effect(VersionUpdateLocale, Effect.map(Localization, localization => new VersionUpdateLocaleService(localization)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-version-update',
  effectLayer: Layer.merge(versionUpdatesLayer, VersionUpdateLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(VersionUpdateService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(VersionUpdates)), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(VersionUpdateLocale), App));
  },
});
