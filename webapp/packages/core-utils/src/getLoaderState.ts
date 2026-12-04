/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ILoadableState } from './ILoadableState.js';

/** Keep resource data getters out of the props inspected by React's development profiler. */
export function getLoaderState(state: ILoadableState): ILoadableState {
  return {
    get exception() {
      return state.exception;
    },
    isLoaded: state.isLoaded.bind(state),
    isLoading: state.isLoading.bind(state),
    isError: state.isError.bind(state),
    load: state.load.bind(state),
    reload: state.reload?.bind(state),
    cancel: state.cancel?.bind(state),
    isCancelled: state.isCancelled?.bind(state),
  };
}
