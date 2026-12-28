/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useTranslate } from '@cloudbeaver/core-blocks';

import { type INotebookCellProps, NotebookCell } from './NotebookCell.js';
import { NotebookCellTextEditor } from './NotebookCellTextEditor.js';

export const NotebookSqlCell = observer(function NotebookSqlCell(props: INotebookCellProps) {
  const translate = useTranslate();

  const label = translate('plugin_notebook_cell_sql');

  return (
    <NotebookCell {...props} label={label}>
      <NotebookCellTextEditor {...props} label={label} />
    </NotebookCell>
  );
});
