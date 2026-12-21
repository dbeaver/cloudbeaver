/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { acquireViewerPresentations, acquireResultActions } from '@cloudbeaver/plugin-data-viewer/module';

import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ResultActionFactory, resultActionFactory } from '@cloudbeaver/plugin-data-viewer';
import { registerLocale } from './LocaleService.js';
import { DVResultTraceDetailsService } from './DVResultTraceDetailsService.js';
import { DVResultTraceDetailsBootstrap } from './DVResultTraceDetailsBootstrap.js';
import { ResultTraceDetailsAction } from './ResultTraceDetailsAction.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-result-trace-details',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const actions = acquireResultActions(services);
    const viewer = acquireViewerPresentations(services);

    if (registerBootstrapSlot && viewer && actions) {
      registerBootstrapSlot(() => new DVResultTraceDetailsBootstrap(viewer.presentations));
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(DVResultTraceDetailsBootstrap))
        .addSingleton(DVResultTraceDetailsBootstrap)
        .addSingleton(Bootstrap, registerLocale);
    }

    if (services && actions) {
      const trace = new DVResultTraceDetailsService(actions.effects);
      serviceCollection.addTransient(DVResultTraceDetailsService, value(trace));
      actions.contribute(
        resultActionFactory(ResultTraceDetailsAction, [], ({ source, result }) => new ResultTraceDetailsAction(source, result, trace)),
      );
    } else {
      serviceCollection
        .addSingleton(DVResultTraceDetailsService)
        .addScoped(ResultTraceDetailsAction)
        .addSingleton(ResultActionFactory, provider =>
          resultActionFactory(
            ResultTraceDetailsAction,
            [],
            ({ source, result }) => new ResultTraceDetailsAction(source, result, provider.getService(DVResultTraceDetailsService)),
          ),
        );
    }
  },
});
