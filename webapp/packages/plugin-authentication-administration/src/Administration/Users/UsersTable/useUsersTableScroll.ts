/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type RefObject, useLayoutEffect, useRef } from 'react';

import type { DataGridRef } from '@cloudbeaver/plugin-data-grid';

import type { IUserFilters } from './Filters/useUsersTableFilters.js';
import type { IUsersTableSort } from './useUsersTableSort.js';

export function useUsersTableScroll(filters: IUserFilters, sort: IUsersTableSort): RefObject<DataGridRef | null> {
  const gridRef = useRef<DataGridRef>(null);
  const scrollKey = JSON.stringify([filters.searchFilter, filters.roleFilter, filters.enabledFilter, sort.field, sort.order]);
  const scrollKeyRef = useRef(scrollKey);

  useLayoutEffect(() => {
    if (scrollKeyRef.current !== scrollKey) {
      gridRef.current?.scrollToCell({ rowIdx: 0 });
      scrollKeyRef.current = scrollKey;
    }
  }, [scrollKey]);

  return gridRef;
}
