/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 */
import { type DragEvent, useState } from 'react';

import { type DnDStoreProvider, useDrop } from '@dbeaver/react-dnd';

import type { NotebookDocument } from './NotebookDocument.js';

export const DRAG_NOTEBOOK_CELL = 'notebook-cell';

type DropPosition = 'before' | 'after';

interface INotebookDrop extends ReturnType<typeof useDrop> {
  position: DropPosition | undefined;
}

export function useNotebookDrop(document: NotebookDocument, index: number, target: 'cell' | 'gap'): INotebookDrop {
  const [position, setPosition] = useState<DropPosition>();

  function getMove(event: DragEvent<HTMLElement>, store: DnDStoreProvider | null) {
    const key = store?.getData(DRAG_NOTEBOOK_CELL);
    const from = document.cells.findIndex(cell => cell.key === key);

    if (from < 0) {
      return;
    }

    const { top, height } = event.currentTarget.getBoundingClientRect();
    const after = target === 'cell' && event.clientY >= top + height / 2;

    const insertion = after ? index + 1 : index;
    const to = from < insertion ? insertion - 1 : insertion;

    return from === to ? undefined : { from, to, after };
  }

  const { props } = useDrop({
    canDrop: (event, store) => {
      const move = getMove(event, store);

      if (!move) {
        setPosition(undefined);

        return false;
      }

      event.stopPropagation();
      setPosition(move.after ? 'after' : 'before');

      return true;
    },
    onDragLeave: () => setPosition(undefined),
    onDrop: (event, store) => {
      setPosition(undefined);

      const move = getMove(event, store);

      if (move) {
        event.preventDefault();
        event.stopPropagation();

        document.move(move.from, move.to);
      }
    },
  });

  return { props, position };
}
