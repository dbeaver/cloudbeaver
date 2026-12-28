/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { s, TextPlaceholder, Translate, useHotkeys, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import type { TabHandlerPanelComponent } from '@cloudbeaver/plugin-navigation-tabs';
import { Button } from '@dbeaver/ui-kit';

import { NotebookCell } from './NotebookCell.js';
import { createMarkdownCell, createSqlCell } from './notebookCells.js';
import { NotebookCellTextEditor } from './NotebookCellTextEditor.js';
import { type INotebookTabState, NotebookEditorService } from './NotebookEditorService.js';
import { NotebookMarkdownCell } from './NotebookMarkdownCell.js';
import { NotebookSqlCell } from './NotebookSqlCell.js';
import style from './NotebookPanel.module.css';

export const NotebookPanel: TabHandlerPanelComponent<INotebookTabState> = observer(function NotebookPanel({ tab }) {
  const styles = useS(style);
  const translate = useTranslate();

  const notebookEditorService = useService(NotebookEditorService);
  const projectInfoResource = useService(ProjectInfoResource);

  const document = notebookEditorService.documents.get(tab.id);
  const project = tab.projectId && projectInfoResource.get(tab.projectId);
  const readOnly = !project || !notebookEditorService.canEdit(project);

  const panelRef = useHotkeys<HTMLElement>(
    ['ctrl+s', 'meta+s'],
    event => {
      event.stopPropagation();
      void notebookEditorService.save(tab);
    },
    { enabled: !!document && !readOnly, enableOnFormTags: true, preventDefault: true },
    [notebookEditorService, tab],
  );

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

  const saving = notebookEditorService.saving.has(tab.id);

  return (
    <section ref={panelRef} className={s(styles, { panel: true })} aria-label={tab.handlerState.resourceKey}>
      {!readOnly && (
        <div className={s(styles, { toolbar: true })}>
          <Button onClick={() => document.add(createSqlCell())}>{translate('plugin_notebook_add_sql')}</Button>
          <Button onClick={() => document.add(createMarkdownCell())}>{translate('plugin_notebook_add_markdown')}</Button>
          <Button disabled={!document.dirty || saving} onClick={() => notebookEditorService.save(tab)}>
            {translate('ui_processing_save')}
          </Button>
        </div>
      )}

      <div className={s(styles, { cells: true })}>
        {document.cells.length === 0 && (
          <TextPlaceholder>
            <Translate token="plugin_notebook_empty" />
          </TextPlaceholder>
        )}

        {document.cells.map((cell, index) => {
          const props = { document, index, readOnly };

          switch (cell.kind) {
            case 'sql':
              return <NotebookSqlCell key={cell.key} {...props} />;
            case 'markdown':
              return <NotebookMarkdownCell key={cell.key} {...props} />;
            case 'other': {
              const label = translate('plugin_notebook_cell_other');

              return (
                <NotebookCell key={cell.key} {...props} label={label}>
                  <NotebookCellTextEditor {...props} label={label} readOnly />
                </NotebookCell>
              );
            }
          }
        })}
      </div>
    </section>
  );
});
