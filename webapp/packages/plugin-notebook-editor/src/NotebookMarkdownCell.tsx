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

import { Icon, s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { IconButton } from '@dbeaver/ui-kit';

import { type INotebookCellProps, NotebookCell } from './NotebookCell.js';
import { NotebookCellTextEditor } from './NotebookCellTextEditor.js';
import style from './NotebookPanel.module.css';

export const NotebookMarkdownCell = observer(function NotebookMarkdownCell(props: INotebookCellProps) {
  const styles = useS(style);
  const translate = useTranslate();

  const cell = props.document.cells[props.index];
  const [preview, setPreview] = useState(!!cell?.source);

  if (!cell) {
    return null;
  }

  const label = translate('plugin_notebook_cell_markdown');
  const toggleLabel = preview ? translate('ui_edit') : translate('plugin_notebook_preview');

  function togglePreview() {
    setPreview(value => !value);
  }

  return (
    <NotebookCell
      {...props}
      label={label}
      actions={
        <IconButton size="small" variant="secondary" title={toggleLabel} aria-label={toggleLabel} onClick={togglePreview}>
          {preview ? <Icon name="edit" viewBox="0 0 13 13" /> : <Icon name="apply" viewBox="0 0 12 10" />}
        </IconButton>
      }
    >
      {preview || props.readOnly ? (
        <div className={s(styles, { preview: true })}>
          <Markdown skipHtml disallowedElements={['img', 'a']} unwrapDisallowed>
            {cell.source}
          </Markdown>
        </div>
      ) : (
        <NotebookCellTextEditor {...props} label={label} spellCheck />
      )}
    </NotebookCell>
  );
});
