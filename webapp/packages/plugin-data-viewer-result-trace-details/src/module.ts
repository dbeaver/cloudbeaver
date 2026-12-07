/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ResultActionFactory, resultActionFactory } from '@cloudbeaver/plugin-data-viewer';
import { LocaleService } from './LocaleService.js';
import { DVResultTraceDetailsService } from './DVResultTraceDetailsService.js';
import { DVResultTraceDetailsBootstrap } from './DVResultTraceDetailsBootstrap.js';
import { ResultTraceDetailsAction } from './ResultTraceDetailsAction.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-result-trace-details',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(DVResultTraceDetailsBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(DVResultTraceDetailsBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(DVResultTraceDetailsBootstrap))
        .addSingleton(DVResultTraceDetailsBootstrap)
        .addSingleton(Bootstrap, LocaleService);
    }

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
  },
});
