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

import type { NotebookDocument } from './NotebookDocument.js';

export class NotebookExecutionContext {
  readonly modelIds = new Map<string, string>();
  execution: IConnectionExecutionContext | undefined = undefined;

  private initialization?: Promise<void>;
  private readonly stopTracking: () => void;

  constructor(
    readonly document: NotebookDocument,
    private association: IConnectionExecutionContextInfo | undefined,
    private readonly disposeResult: (modelId: string) => Promise<void>,
  ) {
    makeObservable<this, 'association'>(this, {
      modelIds: observable.shallow,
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

        for (const key of this.modelIds.keys()) {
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

  initialize(create: () => Promise<void>): Promise<void> {
    this.initialization ??= create().finally(() => {
      this.initialization = undefined;
    });

    return this.initialization;
  }

  setConnection(execution?: IConnectionExecutionContext): void {
    this.execution = execution;
    this.association = execution?.context && { ...execution.context };
  }

  clearResult(key: string): Promise<void> | undefined {
    const modelId = this.modelIds.get(key);

    if (modelId) {
      this.modelIds.delete(key);

      return this.disposeResult(modelId);
    }

    return undefined;
  }

  async clearResults(): Promise<void> {
    await Promise.all(Array.from(this.modelIds.keys(), key => this.clearResult(key)));
  }

  async dispose(): Promise<void> {
    this.stopTracking();
    await this.clearResults();
    await this.execution?.destroy();
  }
}
