/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { ResultDataFormat } from '@cloudbeaver/core-sdk';
import { DatabaseDataAction, IDatabaseDataResult, IDatabaseDataSource } from '@cloudbeaver/plugin-data-viewer';

import { DEFAULT_GROUPING_QUERY_OPERATION } from './DEFAULT_GROUPING_QUERY_OPERATION.js';
import type { IDVResultSetGroupingPresentationState, IGroupingPresentationSnapshot } from './IDVResultSetGroupingPresentationState.js';
import type { IGroupingQueryState } from './IGroupingQueryState.js';

@injectable(() => [IDatabaseDataSource, IDatabaseDataResult])
export class ResultSetGroupingPresentationAction extends DatabaseDataAction<unknown, IDatabaseDataResult> {
  static dataFormat = [ResultDataFormat.Resultset];

  private readonly states = new Map<string, IDVResultSetGroupingPresentationState>();

  getState(modelId: string): IDVResultSetGroupingPresentationState {
    let state = this.states.get(modelId);

    if (!state) {
      state = createGroupingState();
      this.states.set(modelId, state);
    }

    return state;
  }
}

function createGroupingState(): IDVResultSetGroupingPresentationState {
  const listeners = new Set<() => void>();
  const queryListeners = new Set<() => void>();
  let snapshot: IGroupingPresentationSnapshot = {
    presentationId: '',
    valuePresentationId: null,
    query: initialQuery(),
  };

  function publish(next: IGroupingPresentationSnapshot) {
    const queryChanged = snapshot.query !== next.query;
    snapshot = next;

    if (queryChanged) {
      notify(queryListeners);
    }

    notify(listeners);
  }

  return {
    modelId: '',
    getSnapshot: () => snapshot,
    subscribe: listener => subscribe(listeners, listener),
    getQuerySnapshot: () => snapshot.query,
    subscribeQuery: listener => subscribe(queryListeners, listener),
    updateQuery(changes) {
      const current = snapshot.query;
      const { columns = current.columns, functions = current.functions, showDuplicatesOnly = current.showDuplicatesOnly } = changes;

      if (columns !== current.columns || functions !== current.functions || showDuplicatesOnly !== current.showDuplicatesOnly) {
        publish({
          ...snapshot,
          query: {
            columns: columns === current.columns ? columns : [...columns],
            functions: functions === current.functions ? functions : [...functions],
            showDuplicatesOnly,
          },
        });
      }
    },
    clearQuery() {
      publish({ ...snapshot, presentationId: '', query: initialQuery() });
    },
    setPresentationId(id) {
      if (snapshot.presentationId !== id) {
        publish({ ...snapshot, presentationId: id });
      }
    },
    setValuePresentationId(id) {
      if (snapshot.valuePresentationId !== id) {
        publish({ ...snapshot, valuePresentationId: id });
      }
    },
  };
}

function initialQuery(): IGroupingQueryState {
  return { columns: [], functions: [DEFAULT_GROUPING_QUERY_OPERATION], showDuplicatesOnly: false };
}

function subscribe(listeners: Set<() => void>, listener: () => void): () => void {
  const subscription = () => listener();
  listeners.add(subscription);

  return () => listeners.delete(subscription);
}

function notify(listeners: Set<() => void>): void {
  for (const listener of [...listeners]) {
    if (listeners.has(listener)) {
      listener();
    }
  }
}
