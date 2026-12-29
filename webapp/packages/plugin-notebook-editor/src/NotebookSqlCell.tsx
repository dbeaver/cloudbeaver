/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { ActionIconButton, getComputed, s, useClipboard, useResource, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { ConnectionDialectResource, ConnectionInfoResource } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { EditorView, useCodemirrorExtensions } from '@cloudbeaver/plugin-codemirror6';
import { SQLCodeEditor, useSqlDialectExtension } from '@cloudbeaver/plugin-sql-editor-codemirror';
import { SqlEditorNavigatorService } from '@cloudbeaver/plugin-sql-editor-navigation-tab';

import { type INotebookCellProps, NotebookCell } from './NotebookCell.js';
import { NotebookCellResult } from './NotebookCellResult.js';
import { NotebookExecutionService } from './NotebookExecutionService.js';
import style from './NotebookPanel.module.css';

interface Props extends INotebookCellProps {
  tabId: string;
}

export const NotebookSqlCell = observer(function NotebookSqlCell({ tabId, ...props }: Props) {
  const translate = useTranslate();
  const styles = useS(style);

  const copy = useClipboard();
  const sqlEditorNavigatorService = useService(SqlEditorNavigatorService);
  const notebookExecutionService = useService(NotebookExecutionService);
  const connectionInfoResource = useService(ConnectionInfoResource);

  const { document, index, readOnly } = props;
  const cell = document.cells[index];
  const context = notebookExecutionService.getContext(tabId);
  const connectionKey = context?.connectionKey;

  const label = translate('plugin_notebook_cell_sql');
  const openLabel = translate('plugin_notebook_open_sql_editor');
  const copyLabel = translate('ui_copy_to_clipboard');

  const dialectResource = useResource(NotebookSqlCell, ConnectionDialectResource, connectionKey ?? null, {
    active: getComputed(() => !!connectionKey && connectionInfoResource.isConnected(connectionKey)),
  });

  const dialect = useSqlDialectExtension(dialectResource.tryGetData);
  const extensions = useCodemirrorExtensions(undefined, EditorView.contentAttributes.of({ 'aria-label': `${index + 1} · ${label}` }));

  if (dialect) {
    extensions.set(...dialect);
  }

  if (!cell) {
    return null;
  }

  const disabled = !cell.source.trim();
  const model = context?.results.get(cell.key);
  const running = context?.runningCell === cell.key;
  const canRun = context && notebookExecutionService.canExecute(context) && !context.busy && !disabled;
  const executeLabel = running ? translate('ui_cancel') : translate('sql_editor_sql_execution_button_tooltip');

  function execute() {
    if (cell && canRun) {
      notebookExecutionService.execute(tabId, cell);
    }
  }

  return (
    <NotebookCell {...props} label={label}>
      <header className={s(styles, { codeHeader: true })}>
        <code>{cell.language?.toLowerCase()}</code>
        <ActionIconButton
          name={running ? '/icons/timer_stop.svg' : '/icons/sql_exec.svg'}
          title={connectionKey ? executeLabel : translate('plugin_notebook_select_connection')}
          aria-label={executeLabel}
          aria-keyshortcuts={running ? undefined : 'Control+Enter Meta+Enter'}
          disabled={running ? !model?.source.canCancel : !canRun}
          img
          onClick={running ? () => notebookExecutionService.cancel(tabId, cell.key) : execute}
        />
        <ActionIconButton
          name="/icons/ai_insert_query.svg"
          title={openLabel}
          aria-label={openLabel}
          disabled={disabled}
          img
          onClick={() =>
            sqlEditorNavigatorService.openNewEditor({
              query: cell.source,
              connectionKey,
              catalogId: context?.info?.defaultCatalog,
              schemaId: context?.info?.defaultSchema,
            })
          }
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
      <div
        onKeyDownCapture={event => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
            event.preventDefault();
            event.stopPropagation();

            if (!event.repeat) {
              execute();
            }
          }
        }}
      >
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
      </div>
      {model && <NotebookCellResult key={model.id} model={model} />}
    </NotebookCell>
  );
});
