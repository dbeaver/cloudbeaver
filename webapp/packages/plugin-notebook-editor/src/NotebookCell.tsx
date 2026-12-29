/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';

import { ConfirmationDialogDelete, Icon as CoreIcon, s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { useDrag } from '@dbeaver/react-dnd';
import { Icon, IconButton } from '@dbeaver/ui-kit';

import type { NotebookDocument } from './NotebookDocument.js';
import { DRAG_NOTEBOOK_CELL, useNotebookDrop } from './useNotebookDrop.js';
import style from './NotebookPanel.module.css';

export interface INotebookCellProps {
  document: NotebookDocument;
  index: number;
  readOnly: boolean;
}

interface Props extends INotebookCellProps {
  label: string;
  actions?: ReactNode;
  children: ReactNode;
}

export const NotebookCell = observer(function NotebookCell({ document, index, readOnly, label, actions, children }: Props) {
  const styles = useS(style);
  const translate = useTranslate();
  const commonDialogService = useService(CommonDialogService);

  const title = `${index + 1} · ${label}`;
  const up = translate('plugin_notebook_up');
  const down = translate('plugin_notebook_down');
  const remove = translate('ui_delete');

  const { props: dropProps, position } = useNotebookDrop(document, index, 'cell');

  const { isDragging, props } = useDrag({
    draggable: !readOnly && document.cells.length > 1,
    onDragStart: (event, store) => store.setData(DRAG_NOTEBOOK_CELL, document.cells[index]?.key),
  });

  async function deleteCell() {
    const cell = document.cells[index];

    if (!cell || readOnly) {
      return;
    }

    const { status } = await commonDialogService.open(ConfirmationDialogDelete, {
      title: 'ui_data_delete_confirmation',
      message: translate('ui_delete_confirmation_message', undefined, { item: `"${title}"` }),
      confirmActionText: 'ui_delete',
    });

    if (status === DialogueStateResult.Resolved && document.cells[index] === cell) {
      document.remove(index);
    }
  }

  return (
    <section
      {...(!readOnly && dropProps)}
      className={s(styles, { cell: true, dragging: isDragging, before: position === 'before', after: position === 'after' })}
      aria-label={title}
    >
      {!readOnly && (
        <>
          {props.draggable && <span {...props} className={s(styles, { handle: true })} aria-hidden />}
          <div className={s(styles, { controls: true })}>
            {actions}
            <IconButton
              size="small"
              variant="secondary"
              title={up}
              aria-label={up}
              disabled={index === 0}
              onClick={() => document.move(index, index - 1)}
            >
              <Icon name="arrow-up" />
            </IconButton>
            <IconButton
              size="small"
              variant="secondary"
              title={down}
              aria-label={down}
              disabled={index === document.cells.length - 1}
              onClick={() => document.move(index, index + 1)}
            >
              <Icon name="arrow-down" />
            </IconButton>
            <IconButton size="small" variant="secondary" title={remove} aria-label={remove} onClick={deleteCell}>
              <CoreIcon name="trash" viewBox="0 0 24 24" />
            </IconButton>
          </div>
        </>
      )}

      {children}
    </section>
  );
});
