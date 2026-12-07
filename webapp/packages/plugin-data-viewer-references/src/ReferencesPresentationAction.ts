/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action, observable, runInAction } from 'mobx';

import { Disposable } from '@cloudbeaver/core-di';
import {
  DatabaseDataModel,
  type DataViewerService,
  type DataViewerSettingsService,
  type IDatabaseDataModel,
  type ResultSetDataSource,
  type TableViewerStorageService,
} from '@cloudbeaver/plugin-data-viewer';

import type { DataViewerReferencesDataSource } from './DataViewerReferencesDataSource.js';
import type { IDataViewerReferencesPresentationState } from './IDataViewerReferencesState.js';

interface IReferencesPresentationEntry {
  readonly state: IDataViewerReferencesPresentationState;
  readonly close: () => Promise<void>;
}

export class ReferencesPresentationAction extends Disposable {
  private readonly entries = observable.map<string, IReferencesPresentationEntry>(undefined, { deep: false });
  private disposed = false;

  constructor(
    private readonly createDataSource: () => DataViewerReferencesDataSource,
    private readonly dataViewerSettingsService: DataViewerSettingsService,
    private readonly dataViewerService: DataViewerService,
    private readonly tableViewerStorageService: TableViewerStorageService,
  ) {
    super();
  }

  getState(modelId: string): IDataViewerReferencesPresentationState | undefined {
    return this.entries.get(modelId)?.state;
  }

  open = action((originalModel: IDatabaseDataModel<ResultSetDataSource>) => {
    if (this.disposed || originalModel.onDispose.executing || this.entries.has(originalModel.id)) {
      return;
    }

    const source = this.createDataSource();

    source.setKeepExecutionContextOnDispose(true);

    const model = new DatabaseDataModel(source).setCountGain(this.dataViewerSettingsService.getDefaultRowsCount()).setSlice(0);
    this.dataViewerService.trackDataAccess(model);

    const state = observable.object<IDataViewerReferencesPresentationState>(
      { associationId: '', presentationId: '', valuePresentationId: null, model },
      { model: false },
    );

    let closing: Promise<void> | undefined;
    const close = () => (closing ??= disposeModel());
    const disposeModel = async () => {
      runInAction(() => {
        source.retireReference();
        this.entries.delete(originalModel.id);
        this.tableViewerStorageService.remove(model.id);
      });

      try {
        await model.dispose();
      } catch (error) {
        console.error(error);
      } finally {
        originalModel.onDispose.removeHandler(close);
      }
    };

    this.entries.set(originalModel.id, { state, close });
    originalModel.onDispose.addHandler(close);
    this.tableViewerStorageService.add(model);
  });

  protected override dispose(): void {
    this.disposed = true;

    for (const { close } of this.entries.values()) {
      void close();
    }
  }
}
