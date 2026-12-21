/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { acquireViewerPresentations, acquireResultActions } from '@cloudbeaver/plugin-data-viewer/module';

import { Bootstrap, ModuleRegistry, type ApplicationServices, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { IDatabaseDataViewAction, ResultActionFactory, resultActionFactory } from '@cloudbeaver/plugin-data-viewer';
import { registerLocale } from './LocaleService.js';
import { GISViewerBootstrap } from './GISViewerBootstrap.js';
import { ResultSetGISAction } from './ResultSetGISAction.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-gis-viewer',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const actions = acquireResultActions(services);
    const viewer = acquireViewerPresentations(services);

    if (registerBootstrapSlot && viewer && actions) {
      registerBootstrapSlot(() => new GISViewerBootstrap(viewer.values));
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(Bootstrap, GISViewerBootstrap).addSingleton(Bootstrap, registerLocale);
    }

    if (services && actions) {
      actions.contribute(
        resultActionFactory(
          ResultSetGISAction,
          [IDatabaseDataViewAction],
          ({ source, result, action }) => new ResultSetGISAction(source, result, action(IDatabaseDataViewAction)),
        ),
      );
    } else {
      serviceCollection.addScoped(ResultSetGISAction).addSingleton(
        ResultActionFactory,
        resultActionFactory(
          ResultSetGISAction,
          [IDatabaseDataViewAction],
          ({ source, result, action }) => new ResultSetGISAction(source, result, action(IDatabaseDataViewAction)),
        ),
      );
    }
  },
});
