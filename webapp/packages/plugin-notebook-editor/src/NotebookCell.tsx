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

import type { NotebookDocument } from './NotebookDocument.js';
import style from './NotebookPanel.module.css';

interface Props {
  document: NotebookDocument;
  index: number;
  readOnly: boolean;
}

export const NotebookCell = observer(function NotebookCell({ document, index, readOnly }: Props) {
  const styles = useS(style);
  const translate = useTranslate();

  const [preview, setPreview] = useState(false);

  const cell = document.cells[index]!;
  const title = `${index + 1} · ${translate(`plugin_notebook_cell_${cell.kind}`)}`;

  return (
    <section className={s(styles, { cell: true })} aria-label={title}>
      <div className={s(styles, { controls: true })}>
        <strong>{title}</strong>
        {!readOnly && (
          <>
            {cell.kind === 'markdown' && (
              <Button onClick={() => setPreview(!preview)}>{translate(preview ? 'ui_edit' : 'plugin_notebook_preview')}</Button>
            )}
            <Button disabled={index === 0} onClick={() => document.move(index, -1)}>
              {translate('plugin_notebook_up')}
            </Button>
            <Button disabled={index === document.cells.length - 1} onClick={() => document.move(index, 1)}>
              {translate('plugin_notebook_down')}
            </Button>
            <Button onClick={() => document.remove(index)}>{translate('ui_delete')}</Button>
          </>
        )}
      </div>

      {cell.kind === 'markdown' && (preview || readOnly) ? (
        <div className={s(styles, { preview: true })}>
          <Markdown skipHtml disallowedElements={['img', 'a']} unwrapDisallowed>
            {cell.source}
          </Markdown>
        </div>
      ) : (
        <textarea
          className={s(styles, { source: true })}
          aria-label={title}
          value={cell.source}
          readOnly={readOnly || cell.kind === 'other'}
          spellCheck={cell.kind === 'markdown'}
          rows={Math.min(24, Math.max(3, cell.source.split('\n').length + 1))}
          onChange={event => document.edit(index, event.target.value)}
        />
      )}
    </section>
  );
});
