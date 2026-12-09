/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { reaction } from 'mobx';

import { PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { type Connection, ConnectionInfo, type ConnectionInfoResource, EConnectionFeature } from '@cloudbeaver/core-connections';
import { EAdminPermission, SessionPermissions, type SessionPermissionsResource } from '@cloudbeaver/core-root';

import { DataViewerPreferences, type DataViewerSettingsService } from './DataViewerSettingsService.js';
import type { IDatabaseDataModel } from './DatabaseDataModel/IDatabaseDataModel.js';
import { DatabaseDataAccessMode } from './DatabaseDataModel/IDatabaseDataSource.js';
import type { ResultSetDataSource } from './ResultSet/ResultSetDataSource.js';

export interface IErrorActionsContainerData {
  model: IDatabaseDataModel<any>;
}

export class DataViewerService {
  readonly errorActionsContainer: PlaceholderContainer<IErrorActionsContainerData>;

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

  isDataEditable(connection: Connection) {
    if (connection.readOnly || connection.features.includes(EConnectionFeature.restrictDataEdit)) {
      return false;
    }

    const isAdmin = this.sessionPermissionsResource.has(EAdminPermission.admin);
    const disabled = this.dataViewerSettingsService.disableEdit;

    return isAdmin || !disabled;
  }
}

export class DataViewerAccess extends Context.Service<DataViewerAccess, { readonly service: Effect.Effect<DataViewerService> }>()(
  '@cloudbeaver/plugin-data-viewer/DataViewerAccess',
) {
  static readonly layer = Layer.effect(
    DataViewerAccess,
    Effect.gen(function* makeDataViewerAccess() {
      const preferences = yield* DataViewerPreferences;
      const permissions = yield* SessionPermissions;
      const connections = yield* ConnectionInfo;
      const service = yield* Effect.cached(
        Effect.gen(function* acquireDataViewerService() {
          const settings = yield* preferences.service;
          const connectionInfo = yield* connections.resource;

          return new DataViewerService(settings, permissions, connectionInfo);
        }),
      );

      return DataViewerAccess.of({ service });
    }),
  );
}
