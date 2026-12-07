/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Connection, createConnectionParam } from '@cloudbeaver/core-connections';
import { EObjectFeature, type NavNode, type NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';

import type { ContainerDataSource } from './ContainerDataSource.js';
import { DatabaseDataModel } from './DatabaseDataModel/DatabaseDataModel.js';
import type { IDatabaseDataModel } from './DatabaseDataModel/IDatabaseDataModel.js';
import type { DataViewerService } from './DataViewerService.js';
import type { DataViewerSettingsService } from './DataViewerSettingsService.js';
import type { TableViewerStorageService } from './TableViewer/TableViewerStorageService.js';

export class DataViewerTableService {
  constructor(
    private readonly createDataSource: () => ContainerDataSource,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly tableViewerStorageService: TableViewerStorageService,
    private readonly dataViewerService: DataViewerService,
    private readonly dataViewerSettingsService: DataViewerSettingsService,
  ) {}

  create(connection: Connection, node: NavNode | undefined): IDatabaseDataModel<ContainerDataSource> {
    const nodeInfo = this.navNodeManagerService.getNodeContainerInfo(node?.uri ?? '');

    const source = this.createDataSource();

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
