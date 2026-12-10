/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext, type MouseEvent } from 'react';

import type { IGridDataKey } from '@cloudbeaver/plugin-data-viewer';

import type { IDraggingPosition } from '../useGridDragging.js';

export interface IDataGridSelectionContext {
  selectedCells: Map<string, IGridDataKey[]>;
  clearSelection: VoidFunction;
  select: (cell: IDraggingPosition, multiple: boolean, range: boolean, temporary: boolean) => void;
  handleCellMouseDown: (cell: IDraggingPosition, event: MouseEvent<HTMLDivElement>) => void;
  handleCellMouseUp: (cell: IDraggingPosition, event: MouseEvent<HTMLDivElement>) => void;
  selectColumn: (colIdx: number, multiple: boolean) => void;
  selectTable: () => void;
  isSelected: (rowIdx: number, colIdx: number) => boolean;
  getFocusedElementPosition: () => {
    rowIdx: number;
    columnIdx: number;
  } | null;
  selectRange: (startPosition: IDraggingPosition, lastPosition: IDraggingPosition, multiple: boolean, temporary: boolean) => void;
}

export const DataGridSelectionContext = createContext<IDataGridSelectionContext>(undefined as any);
