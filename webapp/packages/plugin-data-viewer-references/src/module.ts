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
import { SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { DataPresentations } from '@cloudbeaver/plugin-data-viewer';

import { LocaleService } from './LocaleService.js';
import { DataViewerReferencesBootstrap } from './DataViewerReferencesBootstrap.js';
import { DataViewerReferencesSettingsService } from './DataViewerReferencesSettingsService.js';

export class ReferenceViewerStartup extends Context.Service<ReferenceViewerStartup, {
  readonly locale: LocaleService;
  readonly settings: Effect.Effect<DataViewerReferencesSettingsService>;
  readonly presentation: Effect.Effect<DataViewerReferencesBootstrap>;
}>()('@cloudbeaver/plugin-data-viewer-references/ReferenceViewerStartup') {
  static readonly layer = Layer.effect(
    ReferenceViewerStartup,
    Effect.gen(function* makeReferenceViewerStartup() {
      const localization = yield* Localization;
      const providers = yield* SettingsProviders;
      const presentations = yield* DataPresentations;
      const settings = yield* Effect.cached(Effect.sync(() => new DataViewerReferencesSettingsService(providers)));

      return ReferenceViewerStartup.of({
        locale: new LocaleService(localization),
        settings,
        presentation: yield* Effect.cached(Effect.map(settings, service => new DataViewerReferencesBootstrap(presentations, service))),
      });
    }),
  );
}

export const referenceViewerLayer = ReferenceViewerStartup.layer.pipe(Layer.provide(Layer.mergeAll(Localization.layer, settingsServicesLayer, DataPresentations.layer)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-references',
  effectLayer: referenceViewerLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ReferenceViewerStartup).presentation), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ReferenceViewerStartup).locale, App))
      .addSingleton(Dependency, proxy(DataViewerReferencesSettingsService))
      .addSingleton(DataViewerReferencesSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ReferenceViewerStartup).settings), App));
  },
});
