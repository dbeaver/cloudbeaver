/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, comparer, computed, makeObservable, observable, reaction } from 'mobx';

import {
  createConnectionParam,
  type IConnectionExecutionContext,
  type IConnectionExecutionContextInfo,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';
import type { IDatabaseDataModel } from '@cloudbeaver/plugin-data-viewer';
import type { QueryDataSource } from '@cloudbeaver/plugin-sql-editor';

import type { NotebookDocument } from './NotebookDocument.js';

export class NotebookExecutionContext {
  readonly results = new Map<string, IDatabaseDataModel<QueryDataSource>>();
  runningCell: string | undefined = undefined;
  connecting = false;
  execution: IConnectionExecutionContext | undefined = undefined;

  private readonly stopTracking: () => void;

  constructor(
    readonly document: NotebookDocument,
    private association: IConnectionExecutionContextInfo | undefined,
    private readonly disposeResult: (model: IDatabaseDataModel<QueryDataSource>) => Promise<void>,
  ) {
    makeObservable<this, 'association'>(this, {
      results: observable.shallow,
      runningCell: observable.ref,
      connecting: observable.ref,
      execution: observable.ref,
      association: observable.ref,
      connectionKey: computed,
      setConnection: action,
      clearResult: action,
    });

    this.stopTracking = reaction(
      () => (this.execution?.context ? document.cells.map(cell => cell.key) : []),
      keys => {
        const active = new Set(keys);

        for (const key of this.results.keys()) {
          if (!active.has(key)) {
            this.clearResult(key);
          }
        }
      },
      { equals: comparer.shallow },
    );
  }

  get info(): IConnectionExecutionContextInfo | undefined {
    return this.execution?.context ?? this.association;
  }

  get connectionKey(): IConnectionInfoParams | undefined {
    const info = this.info;

    return info && createConnectionParam(info.projectId, info.connectionId);
  }

  get busy(): boolean {
    return this.connecting || !!this.runningCell || !!this.execution?.executing;
  }

  setConnection(execution?: IConnectionExecutionContext): void {
    this.execution = execution;
    this.association = execution?.context && { ...execution.context };
  }

  clearResult(key: string): Promise<void> | undefined {
    const model = this.results.get(key);

    if (model) {
      this.results.delete(key);

      return this.disposeResult(model);
    }

    return undefined;
  }

  async clearResults(): Promise<void> {
    await Promise.all(Array.from(this.results.keys(), key => this.clearResult(key)));
  }

  async dispose(): Promise<void> {
    this.stopTracking();
    await this.clearResults();
    await this.execution?.destroy();
  }
}
