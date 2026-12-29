/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { Fragment } from 'react';

import { s, TextPlaceholder, Translate, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { CaptureView } from '@cloudbeaver/core-view';
import type { TabHandlerPanelComponent } from '@cloudbeaver/plugin-navigation-tabs';

import { NotebookCell } from './NotebookCell.js';
import { NotebookCellTextEditor } from './NotebookCellTextEditor.js';
import { NotebookEditorService } from './NotebookEditorService.js';
import { NotebookEditorView } from './NotebookEditorView.js';
import { NotebookFooter } from './NotebookFooter.js';
import { NotebookInsert } from './NotebookInsert.js';
import { NotebookMarkdownCell } from './NotebookMarkdownCell.js';
import { NotebookSqlCell } from './NotebookSqlCell.js';
import { type INotebookTabState, NotebookTabService } from './NotebookTabService.js';
import style from './NotebookPanel.module.css';

export const NotebookPanel: TabHandlerPanelComponent<INotebookTabState> = observer(function NotebookPanel({ tab }) {
  const styles = useS(style);
  const translate = useTranslate();

  const notebookEditorView = useService(NotebookEditorView);
  const notebookEditorService = useService(NotebookEditorService);
  const notebookTabService = useService(NotebookTabService);
  const projectInfoResource = useService(ProjectInfoResource);

  const document = notebookTabService.documents.get(tab.id);
  const { resourceKey } = tab.handlerState;

  const project = tab.projectId && projectInfoResource.get(tab.projectId);
  const readOnly = !project || !notebookEditorService.canEdit(project);

  const codeLabel = translate('plugin_notebook_cell_code');
  const otherLabel = translate('plugin_notebook_cell_other');

  if (!project || !project.canViewResources || !notebookEditorService.enabled) {
    return (
      <TextPlaceholder>
        <Translate token="root_permission_denied" />
      </TextPlaceholder>
    );
  }

  if (!document) {
    return null;
  }

  return (
    <CaptureView view={notebookEditorView} className={s(styles, { panel: true })}>
      <section className={s(styles, { cells: true })} aria-label={resourceKey}>
        {readOnly && document.cells.length === 0 && (
          <TextPlaceholder>
            <Translate token="plugin_notebook_empty" />
          </TextPlaceholder>
        )}

        {document.cells.map((cell, index) => {
          const props = { document, index, readOnly };
          const label = cell.isCode ? cell.language || codeLabel : otherLabel;

          return (
            <Fragment key={cell.key}>
              {!readOnly && <NotebookInsert document={document} index={index} />}
              {cell.isSql && <NotebookSqlCell {...props} />}
              {cell.isMarkdown && <NotebookMarkdownCell {...props} />}
              {!cell.isSql && !cell.isMarkdown && (
                <NotebookCell {...props} label={label}>
                  {cell.isCode && (
                    <header className={s(styles, { codeHeader: true })}>
                      <code>{label}</code>
                    </header>
                  )}
                  <NotebookCellTextEditor {...props} label={label} readOnly={readOnly || !cell.isCode} />
                </NotebookCell>
              )}
            </Fragment>
          );
        })}

        {!readOnly && <NotebookInsert document={document} index={document.cells.length} />}
      </section>

      {!readOnly && <NotebookFooter document={document} resourceKey={resourceKey} />}
    </CaptureView>
  );
});
