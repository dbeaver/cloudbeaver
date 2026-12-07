/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext, type IDataContextProvider } from '@cloudbeaver/core-data-context';

import { DatabaseDataModel } from '../DatabaseDataModel.js';
import type { IDatabaseDataModel } from '../IDatabaseDataModel.js';
import type { IDatabaseDataSource, IDatabaseTaskStatusObservation } from '../IDatabaseDataSource.js';

export interface ILoadingModel extends Pick<IDatabaseDataModel, 'isLoading'> {
  readonly source: Pick<IDatabaseDataSource, 'taskStatusObservation'>;
}

export const DATA_CONTEXT_DV_LOADING_STATUS = createDataContext<IDatabaseTaskStatusObservation>('data-viewer-loading-status');

export const DATA_CONTEXT_DV_KEYBOARD_LOADING = createDataContext<{
  readonly status: IDatabaseTaskStatusObservation;
  readonly loading: boolean;
}>('data-viewer-keyboard-loading');

export function getDatabaseLoadingStatus(model: ILoadingModel | undefined): IDatabaseTaskStatusObservation | undefined {
  return model?.isLoading === DatabaseDataModel.prototype.isLoading ? model.source.taskStatusObservation : undefined;
}

export function readObservedDatabaseMenuLoading(context: IDataContextProvider, model: ILoadingModel): boolean | undefined {
  const status = context.get(DATA_CONTEXT_DV_LOADING_STATUS);

  return status && status === getDatabaseLoadingStatus(model) ? status.getLoading?.() : undefined;
}

export function isDatabaseMenuLoading(context: IDataContextProvider, model: ILoadingModel): boolean {
  return readObservedDatabaseMenuLoading(context, model) ?? model.isLoading();
}

export function readObservedDatabaseKeyboardLoading(context: IDataContextProvider, model: ILoadingModel): boolean | undefined {
  const capture = context.getOwn(DATA_CONTEXT_DV_KEYBOARD_LOADING);

  return capture && capture.status === getDatabaseLoadingStatus(model) ? capture.status.getLoading?.() : undefined;
}

export function isDatabaseActionLoading(context: IDataContextProvider, model: ILoadingModel): boolean {
  return readObservedDatabaseKeyboardLoading(context, model) ?? isDatabaseMenuLoading(context, model);
}
