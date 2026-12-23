/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { reaction } from 'mobx';

import { ConnectionInfoResource, EConnectionFeature, type Connection, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { EAdminPermission, ServerConfigResource, SessionPermissionsResource } from '@cloudbeaver/core-root';
import { PlaceholderContainer } from '@cloudbeaver/core-blocks';

import { DataViewerSettingsService } from './DataViewerSettingsService.js';
import type { IDatabaseDataModel } from './DatabaseDataModel/IDatabaseDataModel.js';
import { DatabaseDataAccessMode } from './DatabaseDataModel/IDatabaseDataSource.js';
import type { ResultSetDataSource } from './ResultSet/ResultSetDataSource.js';

export interface IErrorActionsContainerData {
  model: IDatabaseDataModel<any>;
}

@injectable(() => [DataViewerSettingsService, SessionPermissionsResource, ConnectionInfoResource, ServerConfigResource])
export class DataViewerService {
  readonly errorActionsContainer: PlaceholderContainer<IErrorActionsContainerData>;

  get canReadDataEditor(): boolean {
    return this.sessionPermissionsResource.has(EAdminPermission.admin) || !this.dataViewerSettingsService.disableDataEditorRead;
  }

  get canCopyData() {
    return this.sessionPermissionsResource.has(EAdminPermission.admin) || !this.dataViewerSettingsService.disableCopyData;
  }

  get canExportData() {
    return this.sessionPermissionsResource.has(EAdminPermission.admin) || !this.dataViewerSettingsService.disableExportData;
  }

  constructor(
    private readonly dataViewerSettingsService: DataViewerSettingsService,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly serverConfigResource: ServerConfigResource,
  ) {
    this.errorActionsContainer = new PlaceholderContainer();
  }

  trackDataAccess<TSource extends ResultSetDataSource>(model: IDatabaseDataModel<TSource>): void {
    const dispose = reaction(
      () => {
        const key = model.source.options?.connectionKey;
        const connection = key && this.connectionInfoResource.get(key);

        return !!connection && this.isDataEditable(connection);
      },
      editable => model.setAccess(editable ? DatabaseDataAccessMode.Default : DatabaseDataAccessMode.Readonly),
      { fireImmediately: true },
    );

    model.onDispose.addHandler(() => dispose());
  }

  isSqlFilterEnabled(connectionKey: IConnectionInfoParams): boolean {
    const connection = this.connectionInfoResource.get(connectionKey);

    return (
      !!connection &&
      this.dataViewerSettingsService.sqlFilterEnabled &&
      (!this.serverConfigResource.distributed || this.sessionPermissionsResource.has('sql-execute-query')) &&
      !connection.features.includes(EConnectionFeature.restrictScriptExecute)
    );
  }

  isDataEditable(connection: Connection) {
    if (connection.readOnly || connection.features.includes(EConnectionFeature.restrictDataEdit)) {
      return false;
    }

    const isAdmin = this.sessionPermissionsResource.has(EAdminPermission.admin);
    const disabled = this.dataViewerSettingsService.disableEdit;

    return isAdmin || !disabled;
  }
}
