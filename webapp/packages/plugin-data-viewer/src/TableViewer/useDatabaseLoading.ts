/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useMemo, useSyncExternalStore } from 'react';

import { getDatabaseLoadingStatus, type ILoadingModel } from '../DatabaseDataModel/DataContext/databaseMenuLoading.js';
import type { IDatabaseDataModel } from '../DatabaseDataModel/IDatabaseDataModel.js';
import type { IDatabaseTaskStatusObservation } from '../DatabaseDataModel/IDatabaseDataSource.js';

const subscribeEmpty = () => () => {};
const getEmptySnapshot = () => undefined;

export function useDatabaseLoading(model: ILoadingModel | undefined): boolean {
  const loading = useLoadingSnapshot(getDatabaseLoadingStatus(model));

  return loading ?? model?.isLoading() ?? true;
}

interface IDatabaseLoading {
  readonly loading: boolean;
  readonly sourceLoading: boolean | undefined;
}

export function useDatabaseLoadingState(model: IDatabaseDataModel | undefined): IDatabaseLoading {
  const sourceLoading = useLoadingSnapshot(model?.source.taskStatusObservation);
  const modelLoading = getDatabaseLoadingStatus(model) ? sourceLoading : undefined;

  return { loading: modelLoading ?? model?.isLoading() ?? true, sourceLoading };
}

function useLoadingSnapshot(status: IDatabaseTaskStatusObservation | undefined): boolean | undefined {
  const subscribe = status?.getLoading ? status.subscribe : subscribeEmpty;
  const getSnapshot = status?.getLoading ?? getEmptySnapshot;

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

interface IDatabaseMenuLoading {
  readonly status: IDatabaseTaskStatusObservation;
  readonly observation: {
    readonly getSnapshot: () => boolean | undefined;
    readonly subscribe: IDatabaseTaskStatusObservation['subscribe'];
  };
}

export function useDatabaseMenuLoading(model: IDatabaseDataModel): IDatabaseMenuLoading | undefined {
  const status = getDatabaseLoadingStatus(model);

  return useMemo(() => {
    const getSnapshot = status?.getLoading;

    return getSnapshot ? { status, observation: { getSnapshot, subscribe: status.subscribe } } : undefined;
  }, [status]);
}
