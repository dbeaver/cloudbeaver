/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';

import { s, useS, useTranslate } from '@cloudbeaver/core-blocks';

import { Button } from '@dbeaver/ui-kit';

import type { NotebookDocument } from './NotebookDocument.js';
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

  const title = `${index + 1} · ${label}`;

  return (
    <section className={s(styles, { cell: true })} aria-label={title}>
      <div className={s(styles, { controls: true })}>
        <strong>{title}</strong>
        {!readOnly && (
          <>
            {actions}
            <Button disabled={index === 0} onClick={() => document.move(index, -1)}>
              {translate('plugin_notebook_up')}
            </Button>
            <Button disabled={index === document.cells.length - 1} onClick={() => document.move(index, 1)}>
              {translate('plugin_notebook_down')}
            </Button>
            <Button onClick={() => document.remove(index)}>{translate('ui_delete')}</Button>
          </>
        )}
      </div>

      {children}
    </section>
  );
});
