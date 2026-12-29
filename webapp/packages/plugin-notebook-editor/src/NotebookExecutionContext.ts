/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, comparer, computed, makeObservable, observable, reaction } from 'mobx';

import {
  type ConnectionExecutionContextService,
  createConnectionParam,
  type IConnectionExecutionContext,
  type IConnectionExecutionContextInfo,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';

import type { NotebookDocument } from './NotebookDocument.js';

export class NotebookExecutionContext {
  readonly modelIds = new Map<string, string>();

  private initialization?: Promise<void>;
  private readonly stopTracking: () => void;

  constructor(
    readonly document: NotebookDocument,
    public executionContext: IConnectionExecutionContextInfo | undefined,
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
    readonly disposeResult: (modelId: string) => Promise<void>,
  ) {
    makeObservable(this, {
      modelIds: observable.shallow,
      executionContext: observable.ref,
      connectionKey: computed,
      replaceResult: action,
    });

    this.stopTracking = reaction(
      () => (this.getLiveContext() ? document.cells.map(cell => cell.key) : []),
      keys => {
        const active = new Set(keys);

        for (const key of this.modelIds.keys()) {
          if (!active.has(key)) {
            this.replaceResult(key);
          }
        }
      },
      { equals: comparer.shallow },
    );
  }

  get info(): IConnectionExecutionContextInfo | undefined {
    return this.getLiveContext()?.context ?? this.executionContext;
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

  getLiveContext(): IConnectionExecutionContext | undefined {
    return this.executionContext && this.connectionExecutionContextService.get(this.executionContext.id);
  }

  replaceResult(key: string, modelId?: string): Promise<void> | undefined {
    const previous = this.modelIds.get(key);

    if (modelId) {
      this.modelIds.set(key, modelId);
    } else {
      this.modelIds.delete(key);
    }

    return previous ? this.disposeResult(previous) : undefined;
  }

  async clearResults(): Promise<void> {
    await Promise.all(Array.from(this.modelIds.keys(), key => this.replaceResult(key)));
  }

  async dispose(): Promise<void> {
    this.stopTracking();
    await this.clearResults();
    await this.getLiveContext()?.destroy();
  }
}
