/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { type Connection, type ConnectionExecutionContextService, ConnectionExecutionContexts, createConnectionParam } from '@cloudbeaver/core-connections';
import { EObjectFeature, type NavNode, NavNodeManagement, type NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { type AsyncTaskInfoService, AsyncTasks } from '@cloudbeaver/core-root';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

import { ContainerDataSource } from './ContainerDataSource.js';
import { DatabaseDataModel } from './DatabaseDataModel/DatabaseDataModel.js';
import type { DatabaseDataSourceDependencies } from './DatabaseDataModel/DatabaseDataSource.js';
import type { IDatabaseDataModel } from './DatabaseDataModel/IDatabaseDataModel.js';
import { ResultSourceActions } from './DatabaseDataModel/ResultActionScopes.js';
import { DataViewerAccess, type DataViewerService } from './DataViewerService.js';
import { DataViewerPreferences, type DataViewerSettingsService } from './DataViewerSettingsService.js';
import { TableViewerStorage, type TableViewerStorageService } from './TableViewer/TableViewerStorageService.js';

export class DataViewerTableService {
  constructor(
    private readonly sourceDependencies: DatabaseDataSourceDependencies,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly tableViewerStorageService: TableViewerStorageService,
    private readonly graphQLService: GraphQLService,
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
    private readonly dataViewerService: DataViewerService,
    private readonly dataViewerSettingsService: DataViewerSettingsService,
  ) {}

  create(connection: Connection, node: NavNode | undefined): IDatabaseDataModel<ContainerDataSource> {
    const nodeInfo = this.navNodeManagerService.getNodeContainerInfo(node?.uri ?? '');

    const source = new ContainerDataSource(
      this.sourceDependencies,
      this.graphQLService,
      this.asyncTaskInfoService,
      this.connectionExecutionContextService,
    );

    source
      .setOptions({
        connectionKey: createConnectionParam(connection),
        containerNodePath: node?.uri ?? '',
        schema: nodeInfo.schemaId,
        catalog: nodeInfo.catalogId,
        constraints: [],
        whereFilter: '',
      })
      .setSupportedDataFormats(connection.supportedDataFormats)
      .setConstraintsAvailable(node?.objectFeatures.includes(EObjectFeature.supportsDataFilter) ?? true);

    const dataModel = this.tableViewerStorageService
      .add(new DatabaseDataModel(source))
      .setCountGain(this.dataViewerSettingsService.getDefaultRowsCount())
      .setSlice(0);

    this.dataViewerService.trackDataAccess(dataModel);

    return dataModel;
  }
}

export class DataViewerTables extends Context.Service<DataViewerTables, Effect.Effect<DataViewerTableService>>()(
  '@cloudbeaver/plugin-data-viewer/DataViewerTables',
) {
  static readonly layer = Layer.effect(
    DataViewerTables,
    Effect.gen(function* makeDataViewerTables() {
      const sourceActions = yield* ResultSourceActions;
      const nodes = yield* NavNodeManagement;
      const storage = yield* TableViewerStorage;
      const graphQL = yield* GraphQLTransport;
      const tasks = yield* AsyncTasks;
      const executionContexts = yield* ConnectionExecutionContexts;
      const access = yield* DataViewerAccess;
      const preferences = yield* DataViewerPreferences;

      return yield* Effect.cached(
        Effect.gen(function* makeDataViewerTableService() {
          const nodeManager = yield* nodes;
          const contexts = yield* executionContexts.service;
          const dataViewer = yield* access.service;
          const settings = yield* preferences.service;

          return new DataViewerTableService(sourceActions, nodeManager, storage, graphQL, tasks.legacy, contexts, dataViewer, settings);
        }),
      );
    }),
  );
}
