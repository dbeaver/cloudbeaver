/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Cell, IconOrImage, s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { Button } from '@dbeaver/ui-kit';

import { NotebookCellModel } from './NotebookCellModel.js';
import type { NotebookDocument } from './NotebookDocument.js';
import { useNotebookDrop } from './useNotebookDrop.js';
import style from './NotebookPanel.module.css';

interface Props {
  document: NotebookDocument;
  index: number;
}

export const NotebookInsert = observer(function NotebookInsert({ document, index }: Props) {
  const styles = useS(style);
  const translate = useTranslate();

  const { props, position } = useNotebookDrop(document, index, 'gap');

  const markdownLabel = translate('plugin_notebook_add_markdown');
  const sqlLabel = translate('plugin_notebook_add_sql');

  function addMarkdown() {
    document.add(NotebookCellModel.createMarkdown(), index);
  }

  function addSql() {
    document.add(NotebookCellModel.createSql(), index);
  }

  if (document.cells.length === 0) {
    return (
      <div className={s(styles, { empty: true })}>
        <Cell
          before={<IconOrImage icon="/icons/notebook_markdown.svg" />}
          description={translate('plugin_notebook_add_markdown_description')}
          className="tw:cursor-pointer tw:rounded-sm tw:overflow-hidden"
          aria-label={markdownLabel}
          role="button"
          big
          onClick={addMarkdown}
        >
          {markdownLabel}
        </Cell>
        <Cell
          before={<IconOrImage icon="/icons/sql_script.svg" />}
          description={translate('plugin_notebook_add_sql_description')}
          className="tw:cursor-pointer tw:rounded-sm tw:overflow-hidden"
          aria-label={sqlLabel}
          role="button"
          big
          onClick={addSql}
        >
          {sqlLabel}
        </Cell>
      </div>
    );
  }

  return (
    <div {...props} className={s(styles, { insert: true, dropping: !!position })}>
      <Button variant="ghost" size="small" onClick={addMarkdown}>
        <span aria-hidden>+</span> {markdownLabel}
      </Button>
      <Button variant="ghost" size="small" onClick={addSql}>
        <span aria-hidden>+</span> {sqlLabel}
      </Button>
    </div>
  );
});
