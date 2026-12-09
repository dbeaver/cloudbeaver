/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, type IModule, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { DataValuePanel, IDatabaseDataViewAction, resultAction, resultActionLayer } from '@cloudbeaver/plugin-data-viewer';
import { LocaleService } from './LocaleService.js';
import { GISViewerBootstrap } from './GISViewerBootstrap.js';
import { ResultSetGISAction } from './ResultSetGISAction.js';

class GISViewerStartup extends Context.Service<GISViewerStartup, {
  readonly viewer: GISViewerBootstrap;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-gis-viewer/GISViewerStartup') {
  static readonly layer = Layer.effect(
    GISViewerStartup,
    Effect.gen(function* makeGISViewerStartup() {
      const panel = yield* DataValuePanel;
      const localization = yield* Localization;

      return GISViewerStartup.of({ viewer: new GISViewerBootstrap(panel), locale: new LocaleService(localization) });
    }),
  );
}

const gisViewerModule: IModule = {
  name: '@cloudbeaver/plugin-gis-viewer',
  effectLayer: Layer.merge(
    resultActionLayer(
      resultAction(ResultSetGISAction, ({ source, result, getAction }) => new ResultSetGISAction(source, result, getAction(IDatabaseDataViewAction))),
    ),
    GISViewerStartup.layer.pipe(Layer.provide(Layer.merge(DataValuePanel.layer, Localization.layer))),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(GISViewerStartup).viewer, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(GISViewerStartup).locale, App));
  },
};

export default ModuleRegistry.add(gisViewerModule);
