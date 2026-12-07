/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DynamicTraceProperty } from '@cloudbeaver/core-sdk';
import { type ILoadableState, isContainsException } from '@cloudbeaver/core-utils';
import { IDatabaseDataCacheAction, type IDatabaseDataModel, type ResultSetDataSource } from '@cloudbeaver/plugin-data-viewer';

import { ResultTraceDetailsAction } from './ResultTraceDetailsAction.js';

interface State extends ILoadableState {
  readonly trace: DynamicTraceProperty[] | undefined;
}

export function useResultTraceDetails(model: IDatabaseDataModel<ResultSetDataSource>, resultIndex: number): State {
  const { source } = model;
  const result = source.getResult(resultIndex);

  if (!result) {
    throw new Error('Result index out of range');
  }

  const cache = source.tryGetAction(result, IDatabaseDataCacheAction);
  const traceDetails = source.getAction(result, ResultTraceDetailsAction);

  return {
    get trace() {
      return traceDetails.getTrace(cache);
    },
    get promise() {
      return traceDetails.promise;
    },
    get exception() {
      return traceDetails.exception;
    },
    isLoading: () => traceDetails.promise !== null,
    isError: () => isContainsException(traceDetails.exception),
    isLoaded: () => traceDetails.getTrace(cache) !== undefined,
    load: () => traceDetails.load(result, cache),
  };
}
