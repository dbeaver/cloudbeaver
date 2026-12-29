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
  filterList: IFilterList;
}

export const FiltersTable = observer<Props>(function FiltersTable({ title, editor, filterList }) {
  const translate = useTranslate();
  const style = useS(styles);
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const canAdd = getValidMask(filterList.masks, filterList.newMask) !== null;
  const addLabel = `${translate('ui_add')} · ${title}`;
  const clearLabel = translate('ui_clear');

  function clearMasks() {
    if (editor.activeEdit?.listType === filterList.listType) {
      editor.activeEdit = null;
    }

    filterList.draftMasks = [];
    inputRef.current?.focus();
  }

  return (
    <section className={style['panel']} aria-labelledby={titleId}>
      <Form onSubmit={filterList.addMask}>
        <div className={style['heading']}>
          <span id={titleId}>{title}</span>
          {filterList.masks.length > 0 && (
            <Button variant="ghost" size="small" aria-label={`${clearLabel} · ${title}`} onClick={clearMasks}>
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
            name="newMask"
            state={filterList}
            error={!!filterList.newMask.trim() && !canAdd}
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
      {filterList.masks.length ? (
        <ul className={style['list']}>
          {filterList.masks.map(mask => (
            <FiltersTableItem key={mask} mask={mask} editor={editor} filterList={filterList} />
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
