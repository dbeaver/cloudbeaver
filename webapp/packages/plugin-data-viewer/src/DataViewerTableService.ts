/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Connection, ConnectionExecutionContextService, createConnectionParam } from '@cloudbeaver/core-connections';
import { Container, inject } from '@cloudbeaver/core-di';
import { EObjectFeature, type NavNode, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { AsyncTaskInfoService } from '@cloudbeaver/core-root';
import { GraphQLService } from '@cloudbeaver/core-sdk';

import { ContainerDataSource } from './ContainerDataSource.js';
import { DatabaseDataModel } from './DatabaseDataModel/DatabaseDataModel.js';
import type { IDatabaseDataModel } from './DatabaseDataModel/IDatabaseDataModel.js';
import { DataViewerService } from './DataViewerService.js';
import { DataViewerSettingsService } from './DataViewerSettingsService.js';
import { TableViewerStorageService } from './TableViewer/TableViewerStorageService.js';

export class DataViewerTableService {
  private readonly serviceProvider: Container<any> = inject(Container);
  private readonly navNodeManagerService = inject(NavNodeManagerService);
  private readonly tableViewerStorageService = inject(TableViewerStorageService);
  private readonly graphQLService = inject(GraphQLService);
  private readonly asyncTaskInfoService = inject(AsyncTaskInfoService);
  private readonly connectionExecutionContextService = inject(ConnectionExecutionContextService);
  private readonly dataViewerService = inject(DataViewerService);
  private readonly dataViewerSettingsService = inject(DataViewerSettingsService);

  create(connection: Connection, node: NavNode | undefined): IDatabaseDataModel<ContainerDataSource> {
    const nodeInfo = this.navNodeManagerService.getNodeContainerInfo(node?.uri ?? '');

    const source = new ContainerDataSource(
      this.serviceProvider,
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
