/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useState } from 'react';

import { Button, useExecutor, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { DATA_CONTEXT_NAV_NODE, getNodesFromContext, NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { type TabContainerPanelComponent, useDNDBox } from '@cloudbeaver/core-ui';
import { closeCompletion, EditorView, type IEditorRef, Prec, ReactCodemirrorPanel, useCodemirrorExtensions } from '@cloudbeaver/plugin-codemirror6';
import { SqlEditorSettingsService, type ISqlEditorModeProps } from '@cloudbeaver/plugin-sql-editor';

import {
  ACTIVE_QUERY_EXTENSION,
  QUERY_STATUS_GUTTER_EXTENSION,
  SQLCodeEditor,
  useSQLCodeEditor,
  useSqlDialectExtension,
} from '@cloudbeaver/plugin-sql-editor-codemirror';
import { useHighlightExtensions } from '../useHighlightExtensions.js';
import { useSqlDialectAutocompletion } from '../useSqlDialectAutocompletion.js';
import style from './SQLCodeEditorPanel.module.css';
import { SQL_EDITOR_TAB_EXTENSION } from './SQL_EDITOR_TAB_EXTENSION.js';
import { SqlEditorInfoBar } from './SqlEditorInfoBar.js';
import { useSQLCodeEditorPanel } from './useSQLCodeEditorPanel.js';

export const SQLCodeEditorPanel: TabContainerPanelComponent<ISqlEditorModeProps> = observer(function SQLCodeEditorPanel({ data }) {
  const notificationService = useService(NotificationService);
  const navNodeManagerService = useService(NavNodeManagerService);
  const translate = useTranslate();

  const styles = useS(style);
  const [editorRef, setEditorRef] = useState<IEditorRef | null>(null);

  const editor = useSQLCodeEditor(editorRef);
  const sqlEditorSettingsService = useService(SqlEditorSettingsService);

  const panel = useSQLCodeEditorPanel(data, editor);
  const extensions = useCodemirrorExtensions(undefined, [
    ACTIVE_QUERY_EXTENSION,
    SQL_EDITOR_TAB_EXTENSION,
    Prec.lowest(QUERY_STATUS_GUTTER_EXTENSION),
    EditorView.contentAttributes.of({ 'aria-label': translate('sql_editor_script_editor') }),
  ]);

  const autocompletion = useSqlDialectAutocompletion(data);
  const sqlDialect = useSqlDialectExtension(data.dialect);
  const highlightExtensions = useHighlightExtensions(sqlEditorSettingsService.highlightWhitespace);

  if (autocompletion) {
    extensions.set(...autocompletion);
  }

  if (sqlDialect) {
    extensions.set(...sqlDialect);
  }

  if (highlightExtensions) {
    highlightExtensions.forEach(extension => {
      extensions.set(...extension);
    });
  }

  const dndBox = useDNDBox({
    canDrop: context => context.has(DATA_CONTEXT_NAV_NODE),
    onDrop: async (context, mouse) => {
      const nodes = getNodesFromContext(context);
      const view = editorRef?.view;

      if (view && mouse) {
        try {
          const pos = view.posAtCoords({ x: mouse.x, y: mouse.y }) ?? 1;

          const alias: string[] = [];

          for (const node of nodes) {
            alias.push(await navNodeManagerService.getNodeDatabaseAlias(node.uri));
          }

          const replacement = alias.join(', ');

          if (replacement) {
            view.dispatch({
              changes: { from: pos, to: pos, insert: replacement },
              selection: { anchor: pos, head: pos + replacement.length },
            });

            view.focus();
          }
        } catch (exception: any) {
          notificationService.logException(exception, 'sql_editor_alias_loading_error');
        }
      }
    },
  });

  useExecutor({
    executor: data.onExecute,
    handlers: [
      function updateHighlight() {
        if (editor.view) {
          closeCompletion(editor.view);
        }
      },
    ],
  });

  function applyIncoming() {
    data.model.dataSource?.applyIncoming();
  }

  function keepCurrent() {
    data.model.dataSource?.keepCurrent();
  }

  return (
    <div ref={dndBox.setRef} className={styles['box']}>
      <SQLCodeEditor
        ref={setEditorRef}
        getValue={() => data.value}
        cursor={{
          anchor: data.model.cursor.anchor,
          head: data.model.cursor.head,
        }}
        incomingValue={data.incomingValue}
        extensions={extensions}
        readonly={data.readonly}
        autoFocus
        lineNumbers
        onChange={panel.onQueryChange}
        onCursorChange={selection => panel.onCursorChange(selection.anchor, selection.head)}
      >
        {data.isIncomingChanges && (
          <>
            <ReactCodemirrorPanel className={styles['reactCodemirrorPanel']} top>
              <Button
                variant="ghost"
                size="small"
                title={translate('plugin_sql_editor_new_merge_conflict_keep_current_tooltip')}
                onClick={keepCurrent}
              >
                {translate('plugin_sql_editor_new_merge_conflict_keep_current_label')}
              </Button>
            </ReactCodemirrorPanel>
            <ReactCodemirrorPanel className={styles['reactCodemirrorPanel']} top incomingView>
              <Button
                variant="ghost"
                size="small"
                title={translate('plugin_sql_editor_new_merge_conflict_accept_incoming_tooltip')}
                onClick={applyIncoming}
              >
                {translate('plugin_sql_editor_new_merge_conflict_accept_incoming_label')}
              </Button>
            </ReactCodemirrorPanel>
          </>
        )}
        {editor.state && (
          <ReactCodemirrorPanel>
            <SqlEditorInfoBar state={editor.state} />
          </ReactCodemirrorPanel>
        )}
      </SQLCodeEditor>
    </div>
  );
});
