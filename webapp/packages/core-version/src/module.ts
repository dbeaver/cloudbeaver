/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { coreRootLayer } from '@cloudbeaver/core-root/module';

import { ProductVersions, VersionService } from './VersionService.js';
import { VersionCatalog, VersionResource } from './VersionResource.js';
import { VersionLocaleService } from './VersionLocaleService.js';

export const versionServicesLayer = Layer.merge(ProductVersions.layer, VersionCatalog.layer).pipe(Layer.provide(coreRootLayer));

class VersionLocale extends Context.Service<VersionLocale, VersionLocaleService>()('@cloudbeaver/core-version/VersionLocale') {
  static readonly layer = Layer.effect(VersionLocale, Effect.map(Localization, localization => new VersionLocaleService(localization)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-version',
  effectLayer: Layer.merge(versionServicesLayer, VersionLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(VersionLocale), App))
      .addSingleton(Dependency, proxy(VersionResource))
      .addSingleton(VersionService, factory(app => app.getEffectService(ProductVersions), App))
      .addSingleton(VersionResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(VersionCatalog)), App));
  },
});
