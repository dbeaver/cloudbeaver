/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { s, useS } from '@cloudbeaver/core-blocks';

import type { INotebookCellProps } from './NotebookCell.js';
import style from './NotebookPanel.module.css';

interface Props extends INotebookCellProps {
  label: string;
  spellCheck?: boolean;
}

export const NotebookCellSource = observer(function NotebookCellSource({ document, index, label, readOnly, spellCheck = false }: Props) {
  const styles = useS(style);

  const source = document.cells[index]!.source;
  const rows = Math.min(24, Math.max(3, source.split('\n').length + 1));

  return (
    <textarea
      className={s(styles, { source: true })}
      aria-label={`${index + 1} · ${label}`}
      value={source}
      readOnly={readOnly}
      spellCheck={spellCheck}
      rows={rows}
      onChange={event => document.edit(index, event.target.value)}
    />
  );
});
