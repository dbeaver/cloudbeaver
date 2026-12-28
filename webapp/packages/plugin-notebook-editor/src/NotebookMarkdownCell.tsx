/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import Markdown from 'react-markdown';

import { s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { Button } from '@dbeaver/ui-kit';

import { type INotebookCellProps, NotebookCell } from './NotebookCell.js';
import { NotebookCellTextEditor } from './NotebookCellTextEditor.js';
import style from './NotebookPanel.module.css';

export const NotebookMarkdownCell = observer(function NotebookMarkdownCell(props: INotebookCellProps) {
  const styles = useS(style);
  const translate = useTranslate();

  const [preview, setPreview] = useState(false);

  const cell = props.document.cells[props.index];

  if (!cell) {
    return null;
  }

  const label = translate('plugin_notebook_cell_markdown');
  const toggleLabel = preview ? translate('ui_edit') : translate('plugin_notebook_preview');

  function togglePreview() {
    setPreview(value => !value);
  }

  if (!preview && !props.readOnly) {
    return (
      <NotebookCell {...props} label={label} actions={<Button onClick={togglePreview}>{toggleLabel}</Button>}>
        <NotebookCellTextEditor {...props} label={label} spellCheck />
      </NotebookCell>
    );
  }

  return (
    <NotebookCell {...props} label={label} actions={<Button onClick={togglePreview}>{toggleLabel}</Button>}>
      <div className={s(styles, { preview: true })}>
        <Markdown skipHtml disallowedElements={['img', 'a']} unwrapDisallowed>
          {cell.source}
        </Markdown>
      </div>
    </NotebookCell>
  );
});
