/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, type IServiceProvider, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { AsyncTaskInfoEventHandler, AsyncTaskInfoService } from '@cloudbeaver/core-root';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { ActionService, MenuService } from '@cloudbeaver/core-view';
import {
  DataPresentationService,
  DataViewerSettingsService,
  ResultActionFactory,
  resultActionFactory,
  ResultSetActionComposition,
  TableViewerStorageService,
} from '@cloudbeaver/plugin-data-viewer';

import { DVResultSetGroupingPluginBootstrap } from './DVResultSetGroupingPluginBootstrap.js';
import { GroupingDataSource, type IDataGroupingOptions } from './GroupingDataSource.js';
import { LocaleService } from './LocaleService.js';
import { ResultSetGroupingPresentationAction } from './ResultSetGroupingPresentationAction.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-result-set-grouping',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(DVResultSetGroupingPluginBootstrap, resolveGroupingBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(DVResultSetGroupingPluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, resolveGroupingBootstrap).addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection.addScoped(ResultSetGroupingPresentationAction).addSingleton(
      ResultActionFactory,
      resultActionFactory(ResultSetGroupingPresentationAction, [], ({ source, result }) => new ResultSetGroupingPresentationAction(source, result)),
    );
  },
});

function resolveGroupingBootstrap(provider: IServiceProvider): DVResultSetGroupingPluginBootstrap {
  const dataPresentation = provider.getService(DataPresentationService);
  const menu = provider.getService(MenuService);
  const actions = provider.getService(ActionService);
  const dialogs = provider.getService(CommonDialogService);

  const createDataSource = () => {
    const graphQL = provider.getService(GraphQLService);
    const tasks = provider.getService(AsyncTaskInfoService);
    const taskEvents = provider.getService(AsyncTaskInfoEventHandler);
    const createActions = provider.getService(ResultSetActionComposition).forOptions<IDataGroupingOptions>();

    return new GroupingDataSource(provider, dialogs, taskEvents, graphQL, tasks, createActions);
  };

  return new DVResultSetGroupingPluginBootstrap(dataPresentation, menu, actions, dialogs, () => ({
    createDataSource,
    tableViewerStorageService: provider.getService(TableViewerStorageService),
    dataViewerSettingsService: provider.getService(DataViewerSettingsService),
  }));
}
