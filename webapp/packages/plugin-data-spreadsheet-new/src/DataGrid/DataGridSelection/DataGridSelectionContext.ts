/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext } from 'react';

import type { ICellPosition } from '@cloudbeaver/plugin-data-grid';
import type { IGridDataKey } from '@cloudbeaver/plugin-data-viewer';

export interface ISelectionGesture {
  origin: ICellPosition;
  initialFocus: IGridDataKey | null;
}

export interface IDataGridSelectionContext {
  selectedCells: Map<string, IGridDataKey[]>;
  beginSelection: (origin: ICellPosition) => ISelectionGesture;
  completeSelection: (gesture: ISelectionGesture, modifiers: { multiple: boolean; range: boolean }) => void;
  cancelSelection: VoidFunction;
  select: (cell: ICellPosition) => void;
  selectColumn: (colIdx: number, multiple: boolean) => void;
  selectTable: () => void;
  isSelected: (rowIdx: number, colIdx: number) => boolean;
  getFocusedElementPosition: () => {
    rowIdx: number;
    columnIdx: number;
  } | null;
  selectRange: (startPosition: ICellPosition, lastPosition: ICellPosition, multiple: boolean, temporary: boolean) => void;
}

export const DataGridSelectionContext = createContext<IDataGridSelectionContext>(undefined as any);
