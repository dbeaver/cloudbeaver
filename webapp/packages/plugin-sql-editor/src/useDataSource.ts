/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useEffect } from 'react';

import type { ISqlDataSource } from './SqlDataSource/ISqlDataSource.js';
import { useSqlDataSourceOwner } from './SqlDataSource/SqlDataSourceContext.js';
import { useObservedSqlExecutionContext } from './SqlDataSource/useSqlExecutionContext.js';
import { useScopedSqlEditorService } from './SqlEditor/SqlEditorServiceContext.js';

export function useDataSource(dataSource?: ISqlDataSource): void {
  const sqlEditorService = useScopedSqlEditorService();
  const owner = useSqlDataSourceOwner();

  // TODO: getComputed skips update somehow ...
  const outdated = dataSource && (dataSource.isOutdated() || !dataSource.isLoaded()) && !dataSource.isLoading();
  const handle = useObservedSqlExecutionContext(dataSource, owner)?.handle;

  useEffect(() => {
    if (!outdated) {
      return;
    }

    if (!dataSource.exception || (Array.isArray(dataSource.exception) && !dataSource.exception.some(Boolean))) {
      if (!dataSource?.isLoading()) {
        dataSource.load();
      }
    }
  });

  useEffect(
    () => () => {
      if (handle && owner.getExecutionContext(dataSource)?.handle !== handle) {
        void sqlEditorService.destroyContext(handle);
      }
    },
    [handle, dataSource, owner, sqlEditorService],
  );
}
