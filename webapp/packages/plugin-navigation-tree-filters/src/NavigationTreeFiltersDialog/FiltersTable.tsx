/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useId, useRef } from 'react';

import { Button, Form, InputField, useS, useTranslate } from '@cloudbeaver/core-blocks';

import { getValidMask } from '../NavNodeFilters.js';
import styles from './FiltersTable.module.css';
import { FiltersTableItem } from './FiltersTableItem.js';
import type { IFilterEditor } from './useFilterEditor.js';
import type { IFilterList } from './useFilterList.js';

interface Props {
  title: string;
  editor: IFilterEditor;
  state: IFilterList;
}

export const FiltersTable = observer<Props>(function FiltersTable({ title, editor, state }) {
  const translate = useTranslate();
  const style = useS(styles);
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const canAdd = getValidMask(state.list, state.pending) !== null;
  const addLabel = `${translate('ui_add')} · ${title}`;
  const clearLabel = translate('ui_clear');

  function clear() {
    if (editor.editing?.list === state.name) {
      editor.editing = null;
    }

    state.changes = [];
    inputRef.current?.focus();
  }

  return (
    <section className={style['panel']} aria-labelledby={titleId}>
      <Form onSubmit={state.add}>
        <div className={style['heading']}>
          <span id={titleId}>{title}</span>
          {state.list.length > 0 && (
            <Button variant="ghost" size="small" aria-label={`${clearLabel} · ${title}`} onClick={clear}>
              {clearLabel}
            </Button>
          )}
        </div>
        <div className={style['controls']}>
          <InputField
            ref={inputRef}
            className={style['inputField']}
            aria-labelledby={titleId}
            placeholder={translate('plugin_navigation_tree_filters_placeholder')}
            name="pending"
            state={state}
            error={!!state.pending.trim() && !canAdd}
          />
          <Button
            className={style['add']}
            type="submit"
            icon="add"
            iconSize={24}
            viewBox="0 0 24 24"
            aria-label={addLabel}
            title={addLabel}
            disabled={!canAdd}
          />
        </div>
      </Form>
      {state.list.length ? (
        <ul className={style['list']}>
          {state.list.map(mask => (
            <FiltersTableItem key={mask} name={mask} editor={editor} state={state} />
          ))}
        </ul>
      ) : (
        <div className={style['empty']} role="status">
          {translate('plugin_navigation_tree_filters_empty')}
        </div>
      )}
    </section>
  );
});
