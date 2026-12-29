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

interface IInsertAction {
  label: string;
  description: string;
  icon: string;
  onClick: () => void;
}

export const NotebookInsert = observer(function NotebookInsert({ document, index }: Props) {
  const styles = useS(style);
  const translate = useTranslate();

  const { props, position } = useNotebookDrop(document, index, 'gap');

  const actions: IInsertAction[] = [
    {
      label: translate('plugin_notebook_add_markdown'),
      description: translate('plugin_notebook_add_markdown_description'),
      icon: '/icons/notebook_markdown.svg',
      onClick: () => document.add(NotebookCellModel.createMarkdown(), index),
    },
    {
      label: translate('plugin_notebook_add_sql'),
      description: translate('plugin_notebook_add_sql_description'),
      icon: '/icons/sql_script.svg',
      onClick: () => document.add(NotebookCellModel.createSql(), index),
    },
  ];

  if (!document.isSqlNotebook) {
    actions.push({
      label: translate('plugin_notebook_add_code'),
      description: translate('plugin_notebook_add_code_description'),
      icon: '/icons/notebook_code.svg',
      onClick: () => document.add(NotebookCellModel.createCode(), index),
    });
  }

  if (document.cells.length === 0) {
    return (
      <div className={s(styles, { empty: true })}>
        {actions.map(({ label, description, icon, onClick }) => (
          <Cell
            key={icon}
            before={<IconOrImage icon={icon} />}
            description={description}
            className="tw:cursor-pointer tw:rounded-sm tw:overflow-hidden"
            aria-label={label}
            role="button"
            big
            onClick={onClick}
          >
            {label}
          </Cell>
        ))}
      </div>
    );
  }

  return (
    <div {...props} className={s(styles, { insert: true, dropping: !!position })}>
      {actions.map(({ label, icon, onClick }) => (
        <Button key={icon} variant="ghost" size="small" onClick={onClick}>
          <span aria-hidden>+</span> {label}
        </Button>
      ))}
    </div>
  );
});
