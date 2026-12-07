/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2024 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createDataContext } from '@cloudbeaver/core-data-context';
import type { ISqlDataSource } from '@cloudbeaver/plugin-sql-editor';

export const DATA_CONTEXT_SQL_EDITOR_TAB = createDataContext<boolean>('sql-editor-tab');
export const DATA_CONTEXT_SQL_EDITOR_TAB_DATASOURCE = createDataContext<ISqlDataSource | undefined>('sql-editor-tab-datasource');
