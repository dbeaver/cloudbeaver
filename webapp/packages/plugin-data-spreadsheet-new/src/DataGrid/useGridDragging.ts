/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useEffect, useRef } from 'react';

import { EventContext, EventStopPropagationFlag } from '@cloudbeaver/core-events';
import type { ICellPosition } from '@cloudbeaver/plugin-data-grid';

import type { IDataGridSelectionContext, ISelectionGesture } from './DataGridSelection/DataGridSelectionContext.js';

interface IMouseGesture {
  selection: ISelectionGesture;
  startX: number;
  startY: number;
  dragTarget: ICellPosition | null;
}

const THRESHOLD = 10;
const BODY_DRAGGING_ATTRIBUTE = 'data-grid-dragging';

function getCellPositionFromEvent(event: React.MouseEvent<HTMLDivElement>): ICellPosition | undefined {
  const cell = event.target instanceof Element ? event.target.closest<HTMLElement>('[role="gridcell"]') : null;

  if (!cell || !event.currentTarget.contains(cell)) {
    return;
  }

  const { rowIndex, columnIndex } = cell.dataset;

  if (!rowIndex || !columnIndex) {
    return;
  }

  return { rowIdx: Number(rowIndex), colIdx: Number(columnIndex) };
}

function isSameCell(a: ICellPosition, b: ICellPosition) {
  return a.rowIdx === b.rowIdx && a.colIdx === b.colIdx;
}

export function useGridDragging(
  selection: IDataGridSelectionContext,
  onDragStart: (position: ICellPosition) => void,
): Pick<React.DOMAttributes<HTMLDivElement>, 'onMouseDownCapture' | 'onMouseMove' | 'onMouseUp'> {
  const active = useRef<IMouseGesture | null>(null);

  const endGesture = useCallback(() => {
    const gesture = active.current;

    if (gesture) {
      active.current = null;
      document.body.removeAttribute(BODY_DRAGGING_ATTRIBUTE);
    }

    return gesture;
  }, []);

  const cancelGesture = useCallback(() => {
    if (endGesture()) {
      selection.cancelSelection();
    }
  }, [endGesture, selection]);

  function onMouseDownCapture(event: React.MouseEvent<HTMLDivElement>) {
    cancelGesture();

    if (event.button !== 0) {
      return;
    }

    const origin = getCellPositionFromEvent(event);

    if (origin) {
      // Start before the grid moves focus to the pressed cell.
      active.current = { selection: selection.beginSelection(origin), startX: event.clientX, startY: event.clientY, dragTarget: null };
      document.body.setAttribute(BODY_DRAGGING_ATTRIBUTE, '');
    }
  }

  function onMouseMove(event: React.MouseEvent<HTMLDivElement>) {
    const gesture = active.current;

    if (!gesture) {
      return;
    }

    const position = getCellPositionFromEvent(event);

    if (!position || (gesture.dragTarget && isSameCell(gesture.dragTarget, position))) {
      return;
    }

    if (!gesture.dragTarget) {
      const delta = Math.max(Math.abs(gesture.startX - event.clientX), Math.abs(gesture.startY - event.clientY));

      if (delta <= THRESHOLD) {
        return;
      }

      onDragStart(gesture.selection.origin);
    }

    gesture.dragTarget = position;
    selection.selectRange(gesture.selection.origin, position, event.ctrlKey || event.metaKey, true);
  }

  function onMouseUp(event: React.MouseEvent<HTMLDivElement>) {
    if (!active.current || event.button !== 0) {
      return;
    }

    if (EventContext.has(event, EventStopPropagationFlag)) {
      cancelGesture();
      return;
    }

    if (active.current.dragTarget) {
      return;
    }

    const cell = getCellPositionFromEvent(event);
    const gesture = endGesture()!;

    if (cell && isSameCell(gesture.selection.origin, cell)) {
      selection.completeSelection(gesture.selection, { multiple: event.ctrlKey || event.metaKey, range: event.shiftKey });
    } else {
      selection.cancelSelection();
    }
  }

  useEffect(() => {
    function finishDrag(event: MouseEvent) {
      if (event.button !== 0) {
        return;
      }

      const gesture = endGesture();

      if (gesture?.dragTarget) {
        selection.selectRange(gesture.selection.origin, gesture.dragTarget, event.ctrlKey || event.metaKey, false);
      } else if (gesture) {
        selection.cancelSelection();
      }
    }

    document.addEventListener('mouseup', finishDrag);
    window.addEventListener('blur', cancelGesture);

    return () => {
      document.removeEventListener('mouseup', finishDrag);
      window.removeEventListener('blur', cancelGesture);
      cancelGesture();
    };
  }, [cancelGesture, endGesture, selection]);

  return { onMouseDownCapture, onMouseMove, onMouseUp };
}
