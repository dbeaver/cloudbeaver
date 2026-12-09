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
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { DataPresentations } from '@cloudbeaver/plugin-data-viewer';
import { LocaleService } from './LocaleService.js';
import { DVResultTraceDetailsService } from './DVResultTraceDetailsService.js';
import { DVResultTraceDetailsBootstrap } from './DVResultTraceDetailsBootstrap.js';

class ResultTraceDetails extends Context.Service<ResultTraceDetails, DVResultTraceDetailsService>()(
  '@cloudbeaver/plugin-data-viewer-result-trace-details/ResultTraceDetails',
) {
  static readonly layer = Layer.effect(ResultTraceDetails, Effect.map(GraphQLTransport, transport => new DVResultTraceDetailsService(transport)));
}

class ResultTraceStartup extends Context.Service<ResultTraceStartup, {
  readonly presentation: DVResultTraceDetailsBootstrap;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-data-viewer-result-trace-details/ResultTraceStartup') {
  static readonly layer = Layer.effect(
    ResultTraceStartup,
    Effect.gen(function* makeResultTraceStartup() {
      const presentations = yield* DataPresentations;
      const localization = yield* Localization;
      return ResultTraceStartup.of({ presentation: new DVResultTraceDetailsBootstrap(presentations), locale: new LocaleService(localization) });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-result-trace-details',
  effectLayer: Layer.merge(
    ResultTraceDetails.layer.pipe(Layer.provide(GraphQLTransport.layer)),
    ResultTraceStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, DataPresentations.layer))),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(DVResultTraceDetailsBootstrap))
      .addSingleton(DVResultTraceDetailsBootstrap, factory(app => app.getEffectService(ResultTraceStartup).presentation, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ResultTraceStartup).locale, App))
      .addSingleton(DVResultTraceDetailsService, factory(app => app.getEffectService(ResultTraceDetails), App));
  },
});
