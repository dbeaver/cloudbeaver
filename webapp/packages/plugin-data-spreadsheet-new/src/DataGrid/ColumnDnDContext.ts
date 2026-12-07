/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext } from 'react';
import type { ColumnDropSide } from './getDropSide.js';

export interface IColumnDnDSnapshot {
  readonly dropTargetColumnIndex: number | null;
  readonly dropSide: ColumnDropSide;
  readonly isDragging: boolean;
}

export interface IColumnDnDState {
  getSnapshot(): IColumnDnDSnapshot;
  subscribe(listener: () => void): () => void;
  setDropTarget(columnIndex: number | null, side?: ColumnDropSide): void;
  setDragging(isDragging: boolean): void;
}

export const ColumnDnDContext = createContext<IColumnDnDState | null>(null);

export function createColumnDnDState(): IColumnDnDState {
  let snapshot: IColumnDnDSnapshot = { dropTargetColumnIndex: null, dropSide: null, isDragging: false };
  const listeners = new Set<() => void>();

  function publish(next: IColumnDnDSnapshot) {
    snapshot = next;

    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        listener();
      }
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      const notify = () => listener();
      listeners.add(notify);

      return () => listeners.delete(notify);
    },
    setDropTarget(columnIndex, side = null) {
      if (snapshot.dropTargetColumnIndex !== columnIndex || snapshot.dropSide !== side) {
        publish({ ...snapshot, dropTargetColumnIndex: columnIndex, dropSide: side });
      }
    },
    setDragging(isDragging) {
      if (snapshot.isDragging !== isDragging) {
        publish({ ...snapshot, isDragging });
      }
    },
  };
}
