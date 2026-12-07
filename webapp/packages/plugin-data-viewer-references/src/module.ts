/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ConnectionExecutionContextService } from '@cloudbeaver/core-connections';
import { Bootstrap, type IServiceProvider, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { AsyncTaskInfoService } from '@cloudbeaver/core-root';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { SettingsProviderService } from '@cloudbeaver/core-settings';
import {
  DataViewerService,
  DataViewerSettingsService,
  type IDataContainerOptions,
  ResultActionFactory,
  resultActionFactory,
  ResultSetActionComposition,
  TableViewerStorageService,
} from '@cloudbeaver/plugin-data-viewer';

import { LocaleService } from './LocaleService.js';
import { DataViewerReferencesDataSource } from './DataViewerReferencesDataSource.js';
import { DataViewerReferencesBootstrap } from './DataViewerReferencesBootstrap.js';
import { DataViewerReferencesSettingsService } from './DataViewerReferencesSettingsService.js';
import { ReferencesPresentationAction } from './ReferencesPresentationAction.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-references',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(DataViewerReferencesBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(DataViewerReferencesBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, DataViewerReferencesBootstrap).addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection
      .addSingleton(
        DataViewerReferencesSettingsService,
        provider => new DataViewerReferencesSettingsService(provider.getService(SettingsProviderService)),
      )
      .addScoped(ReferencesPresentationAction, resolveReferencesPresentationAction)
      .addSingleton(ResultActionFactory, provider =>
        resultActionFactory(ReferencesPresentationAction, [], () => resolveReferencesPresentationAction(provider)),
      );
  },
});

function resolveReferencesPresentationAction(provider: IServiceProvider): ReferencesPresentationAction {
  const connections = provider.getService(ConnectionExecutionContextService);
  const graphQL = provider.getService(GraphQLService);
  const tasks = provider.getService(AsyncTaskInfoService);
  const settings = provider.getService(DataViewerSettingsService);
  const dataViewer = provider.getService(DataViewerService);
  const storage = provider.getService(TableViewerStorageService);
  const createActions = provider.getService(ResultSetActionComposition).forOptions<IDataContainerOptions>();

  return new ReferencesPresentationAction(
    () => new DataViewerReferencesDataSource(provider, connections, graphQL, tasks, createActions),
    settings,
    dataViewer,
    storage,
  );
}
