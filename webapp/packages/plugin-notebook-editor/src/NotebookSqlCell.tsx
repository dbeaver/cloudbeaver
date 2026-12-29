/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { ActionIconButton, s, useClipboard, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { EditorView, useCodemirrorExtensions } from '@cloudbeaver/plugin-codemirror6';
import { SQLCodeEditor, useSqlDialectExtension } from '@cloudbeaver/plugin-sql-editor-codemirror';
import { SqlEditorNavigatorService } from '@cloudbeaver/plugin-sql-editor-navigation-tab';

import { type INotebookCellProps, NotebookCell } from './NotebookCell.js';
import style from './NotebookPanel.module.css';

export const NotebookSqlCell = observer(function NotebookSqlCell(props: INotebookCellProps) {
  const translate = useTranslate();
  const styles = useS(style);

  const copy = useClipboard();
  const sqlEditorNavigatorService = useService(SqlEditorNavigatorService);

  const { document, index, readOnly } = props;
  const cell = document.cells[index];

  const label = translate('plugin_notebook_cell_sql');
  const openLabel = translate('plugin_notebook_open_sql_editor');
  const copyLabel = translate('ui_copy_to_clipboard');

  const dialect = useSqlDialectExtension();
  const extensions = useCodemirrorExtensions(undefined, EditorView.contentAttributes.of({ 'aria-label': `${index + 1} · ${label}` }));

  if (dialect) {
    extensions.set(...dialect);
  }

  if (!cell) {
    return null;
  }

  const disabled = !cell.source.trim();

  return (
    <NotebookCell {...props} label={label}>
      <header className={s(styles, { codeHeader: true })}>
        <code>{cell.language?.toLowerCase()}</code>
        <ActionIconButton
          name="/icons/ai_insert_query.svg"
          title={openLabel}
          aria-label={openLabel}
          disabled={disabled}
          img
          onClick={() => sqlEditorNavigatorService.openNewEditor({ query: cell.source })}
        />
        <ActionIconButton
          name="/icons/ai_copy_query.svg"
          title={copyLabel}
          aria-label={copyLabel}
          disabled={disabled}
          img
          onClick={() => copy(cell.source, true)}
        />
      </header>
      <SQLCodeEditor
        className={s(styles, { sql: true })}
        value={cell.source}
        extensions={extensions}
        readonly={readOnly}
        tabIndentation={false}
        foldGutter={false}
        highlightActiveLine
        lineWrapping
        syntaxHighlighting
        onChange={value => document.edit(index, value)}
      />
    </NotebookCell>
  );
});
