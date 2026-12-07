/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Disposable, injectable, IServiceProvider } from '@cloudbeaver/core-di';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import type { ISqlEditorModel } from './ISqlEditorModel.js';
import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { SqlEditorModel } from './SqlEditorModel.js';
import type { QueryDataSource } from '../QueryDataSource.js';

type CreateSqlEditorModel = () => ISqlEditorModel<any>;
export type SqlEditorModelAccess = Pick<SqlEditorModelService, 'getModel' | 'getOrCreate' | 'subscribeModelRetirement'>;

@injectable(() => [IServiceProvider])
export class SqlEditorModelService extends Disposable {
  private readonly models: Map<string, ISqlEditorModel<any>>;
  private readonly createModel: CreateSqlEditorModel;
  private readonly onModelRetired = new SyncExecutor<string>();
  private readonly pendingDisposals = new Set<Promise<void>>();
  private retirement?: Promise<void>;

  constructor(serviceProvider: IServiceProvider);
  constructor(createModel: CreateSqlEditorModel);
  constructor(input: IServiceProvider | CreateSqlEditorModel) {
    super();
    this.createModel = typeof input === 'function' ? input : () => input.getService(SqlEditorModel);
    this.models = new Map();
  }

  getModel(editorId: string): ISqlEditorModel | undefined {
    return this.models.get(editorId);
  }

  subscribeModelRetirement(editorId: string, listener: () => void): () => void {
    const handleRetirement = (id: string) => {
      if (id === editorId) {
        listener();
      }
    };

    this.onModelRetired.addHandler(handleRetirement);

    return () => this.onModelRetired.removeHandler(handleRetirement);
  }

  getOrCreate<TDataSource extends QueryDataSource>(state: ISqlEditorTabState): ISqlEditorModel<TDataSource> {
    if (this.retirement) {
      throw new Error('SQL editor model service has retired');
    }

    let model = this.models.get(state.editorId);

    if (!model) {
      model = this.createModel();

      model.setState(state);
      this.models.set(state.editorId, model);
    }

    return model;
  }

  async destroy(editorId: string): Promise<void> {
    if (this.retirement) {
      return this.retirement;
    }

    const model = this.models.get(editorId);

    if (!model) {
      return;
    }

    this.models.delete(editorId);
    const { promise, resolve } = Promise.withResolvers<void>();
    this.pendingDisposals.add(promise);

    try {
      this.onModelRetired.execute(editorId);
    } finally {
      try {
        await this.disposeModel(model);
      } finally {
        this.pendingDisposals.delete(promise);
        resolve();
      }
    }
  }

  async destroySilent(editorId: string): Promise<void> {
    await this.destroy(editorId);
  }

  async unload(editorId: string): Promise<void> {
    await this.destroy(editorId);
  }

  retire(): Promise<void> {
    return (this.retirement ??= Promise.resolve().then(() => this.releaseOwnedModels()));
  }

  protected override dispose(): Promise<void> {
    return this.retire();
  }

  private async releaseOwnedModels(): Promise<void> {
    await Promise.all(this.pendingDisposals);

    for (const model of this.models.values()) {
      await this.disposeModel(model);
    }

    this.models.clear();
  }

  private async disposeModel(model: ISqlEditorModel): Promise<void> {
    try {
      await model[Symbol.asyncDispose]?.();
    } catch (error) {
      console.error(error);
    }
  }
}
