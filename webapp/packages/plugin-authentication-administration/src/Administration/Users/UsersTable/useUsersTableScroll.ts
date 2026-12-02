/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type RefObject, useLayoutEffect, useRef } from 'react';

import type { DataGridRef } from '@cloudbeaver/plugin-data-grid';

export function useUsersTableScroll(nextOffset: number): RefObject<DataGridRef | null> {
  const gridRef = useRef<DataGridRef>(null);

  useLayoutEffect(() => {
    if (nextOffset === 0) {
      gridRef.current?.scrollToCell({ rowIdx: 0 });
    }
  }, [nextOffset]);

  return gridRef;
}
