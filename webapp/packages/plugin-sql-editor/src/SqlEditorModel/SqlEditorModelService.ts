/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { AppEffectRuntime } from '@cloudbeaver/core-di';

import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import type { QueryDataSource } from '../QueryDataSource.js';
import type { ISqlEditorModel } from './ISqlEditorModel.js';
import type { SqlEditorModels } from './SqlEditorModels.js';

export class SqlEditorModelService {
  constructor(
    private readonly runtime: AppEffectRuntime,
    private readonly models: SqlEditorModels['Service'],
  ) {}

  getOrCreate<TDataSource extends QueryDataSource>(state: ISqlEditorTabState): ISqlEditorModel<TDataSource> {
    return this.runtime.runSync(this.models.getOrCreate<TDataSource>(state));
  }

  destroy(editorId: string): Promise<void> {
    return this.runtime.runPromise(this.models.destroy(editorId));
  }

  async destroySilent(editorId: string): Promise<void> {
    await this.destroy(editorId);
  }

  async unload(editorId: string): Promise<void> {
    await this.destroy(editorId);
  }
}
