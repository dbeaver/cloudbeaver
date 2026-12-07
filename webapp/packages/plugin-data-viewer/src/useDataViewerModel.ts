/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable, runInAction } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import { type DatabaseConnection, type IConnectionInfoParams, useConnectionExactQuery } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { type ILoadableState, isContainsException, LoadingError } from '@cloudbeaver/core-utils';

import { TableViewerStorageService } from './TableViewer/TableViewerStorageService.js';

export interface IDataViewerDatabaseDataModel extends ILoadableState {
  connectionKey: IConnectionInfoParams | undefined;
  tableViewerStorageService: TableViewerStorageService;
  tableId?: string;
  _exception?: Error[] | Error | null;
  _loading: boolean;
  _init(): Promise<void>;
  init(connection: DatabaseConnection): void | Promise<void>;
  load(): Promise<void>;
}

interface IDataViewerConnectionInputs {
  connection: DatabaseConnection | undefined;
  connectionLoading: boolean;
  connectionException: Error | null;
  connectionReady: boolean;
}

export function useDataViewerModel(
  connectionKey: IConnectionInfoParams | undefined,
  init: IDataViewerDatabaseDataModel['init'],
  tableId?: string,
): IDataViewerDatabaseDataModel {
  const tableViewerStorageService = useService(TableViewerStorageService);
  const query = useConnectionExactQuery(connectionKey);

  const state = useObservableRef<IDataViewerDatabaseDataModel & IDataViewerConnectionInputs>(
    () => ({
      _exception: null,
      _loading: false,
      get exception(): Error[] | Error | null | undefined {
        return this.connectionException ?? this._exception;
      },
      isLoading(): boolean {
        return this.connectionLoading || this._loading;
      },
      isLoaded(): boolean {
        return (!this.connectionKey || this.connectionReady) && this.tableViewerStorageService.get(this.tableId || '') !== undefined;
      },
      isLoadable(): boolean {
        return this.connectionReady && !!this.connection && !this._loading;
      },
      isError(): boolean {
        return isContainsException(this.exception);
      },
      async reload() {
        if (this.connectionException instanceof LoadingError) {
          this.connectionException.refresh();
          return;
        }

        await this._init();
      },
      async load() {
        if (isContainsException(this.exception)) {
          return;
        }

        await this._init();
      },
      resetException() {
        this._exception = null;
      },
      async _init() {
        const connection = this.connection;

        if (this._loading || !this.connectionReady || !connection) {
          return;
        }

        this._loading = true;

        try {
          await this.init(connection);
          runInAction(() => {
            this._exception = null;
          });
        } catch (exception: any) {
          runInAction(() => {
            this._exception = exception;
          });
        } finally {
          runInAction(() => {
            this._loading = false;
          });
        }
      },
    }),
    {
      exception: computed,
      connection: observable.ref,
      connectionLoading: observable.ref,
      connectionReady: observable.ref,
      connectionException: observable.ref,
      _loading: observable.ref,
      _exception: observable.ref,
      isLoaded: action.bound,
      isLoading: action.bound,
      isError: action.bound,
      reload: action.bound,
      _init: action.bound,
    },
    {
      connectionKey,
      tableId,
      tableViewerStorageService,
      init,
      connection: query.connection,
      connectionLoading: query.loading,
      connectionReady: query.ready,
      connectionException: query.exception,
    },
  );

  return state;
}
