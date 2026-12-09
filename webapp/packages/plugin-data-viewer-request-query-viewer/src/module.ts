/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { DataViewerTableHeader } from '@cloudbeaver/plugin-data-viewer';
import { dataViewerTableHeaderLayer } from '@cloudbeaver/plugin-data-viewer/module';

import { DataViewerRequestQueryViewerBootstrap } from './DataViewerRequestQueryViewerBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { DataViewerRequestQueryViewerSettingsService } from './DataViewerRequestQueryViewerSettingsService.js';

export class RequestQueryViewerStartup extends Context.Service<RequestQueryViewerStartup, {
  readonly locale: LocaleService;
  readonly settings: Effect.Effect<DataViewerRequestQueryViewerSettingsService>;
  readonly header: Effect.Effect<DataViewerRequestQueryViewerBootstrap>;
}>()('@cloudbeaver/plugin-data-viewer-request-query-viewer/RequestQueryViewerStartup') {
  static readonly layer = Layer.effect(
    RequestQueryViewerStartup,
    Effect.gen(function* makeRequestQueryViewerStartup() {
      const localization = yield* Localization;
      const providers = yield* SettingsProviders;
      const header = yield* DataViewerTableHeader;
      const settings = yield* Effect.cached(Effect.sync(() => new DataViewerRequestQueryViewerSettingsService(providers)));

      return RequestQueryViewerStartup.of({
        locale: new LocaleService(localization),
        settings,
        header: yield* Effect.cached(Effect.map(settings, service => new DataViewerRequestQueryViewerBootstrap(header, service))),
      });
    }),
  );
}

export const requestQueryViewerLayer = RequestQueryViewerStartup.layer.pipe(Layer.provide(Layer.mergeAll(Localization.layer, settingsServicesLayer, dataViewerTableHeaderLayer)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-request-query-viewer',
  effectLayer: requestQueryViewerLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(DataViewerRequestQueryViewerBootstrap))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(RequestQueryViewerStartup).locale, App))
      .addSingleton(DataViewerRequestQueryViewerBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(RequestQueryViewerStartup).header), App))
      .addSingleton(DataViewerRequestQueryViewerSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(RequestQueryViewerStartup).settings), App));
  },
});
