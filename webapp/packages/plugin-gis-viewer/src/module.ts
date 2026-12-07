/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { IDatabaseDataViewAction, ResultActionFactory, resultActionFactory } from '@cloudbeaver/plugin-data-viewer';
import { LocaleService } from './LocaleService.js';
import { GISViewerBootstrap } from './GISViewerBootstrap.js';
import { ResultSetGISAction } from './ResultSetGISAction.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-gis-viewer',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(GISViewerBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(GISViewerBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, GISViewerBootstrap).addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection.addScoped(ResultSetGISAction).addSingleton(
      ResultActionFactory,
      resultActionFactory(
        ResultSetGISAction,
        [IDatabaseDataViewAction],
        ({ source, result, action }) => new ResultSetGISAction(source, result, action(IDatabaseDataViewAction)),
      ),
    );
  },
});
