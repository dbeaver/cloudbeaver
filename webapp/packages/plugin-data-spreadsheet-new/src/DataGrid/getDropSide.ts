/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useContext, useSyncExternalStore } from 'react';

import { ColumnDnDContext, type IColumnDnDSnapshot } from './ColumnDnDContext.js';
import type { IColumnInfo } from './TableDataContext.js';

export type ColumnDropSide = 'left' | 'right' | null;

const subscribeEmpty = () => () => {};
const getEmpty = () => null;

export function useColumnDropSide(columnInfo: IColumnInfo | undefined): ColumnDropSide {
  const columnDnD = useContext(ColumnDnDContext);

  return useSyncExternalStore(columnDnD?.subscribe ?? subscribeEmpty, () => getDropSide(columnInfo, columnDnD?.getSnapshot() ?? null), getEmpty);
}

export function getDropSide(columnInfo: IColumnInfo | undefined, columnDnDContext: IColumnDnDSnapshot | null): ColumnDropSide {
  if (columnInfo?.key !== null && columnDnDContext?.dropTargetColumnIndex === columnInfo?.key.index && columnDnDContext?.isDragging) {
    return columnDnDContext.dropSide;
  }

  return null;
}
