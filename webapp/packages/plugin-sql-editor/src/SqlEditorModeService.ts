/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { TabsContainer } from '@cloudbeaver/core-ui';

import type { ISqlEditorTabState } from './ISqlEditorTabState.js';
import type { ISQLEditorData } from './SqlEditor/ISQLEditorData.js';

export interface ISqlEditorModeProps {
  state: ISqlEditorTabState;
  data: ISQLEditorData;
}

export class SqlEditorModeService {
  readonly tabsContainer: TabsContainer<ISqlEditorModeProps>;

  constructor() {
    this.tabsContainer = new TabsContainer('SQL Editor Mode');
  }
}

export class SqlEditorModes extends Context.Service<SqlEditorModes, SqlEditorModeService>()('@cloudbeaver/plugin-sql-editor/SqlEditorModes') {
  static readonly layer = Layer.sync(SqlEditorModes, () => new SqlEditorModeService());
}
