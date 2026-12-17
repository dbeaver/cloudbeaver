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

import type { NavFiltersFormPart } from '../NavFiltersFormPart.js';
import type { NavFilterMasks } from '../NavNodeFilters.js';
import styles from './FiltersTable.module.css';
import { FiltersTableItem } from './FiltersTableItem.js';

interface Props {
  title: string;
  part: NavFiltersFormPart;
  list: keyof NavFilterMasks;
}

export const FiltersTable = observer<Props>(function FiltersTable({ title, part, list }) {
  const translate = useTranslate();
  const style = useS(styles);
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const filters = part.current[list];
  const addLabel = `${translate('ui_add')} · ${title}`;
  const clearLabel = translate('ui_clear');

  function clear() {
    part.clear(list);
    inputRef.current?.focus();
  }

  return (
    <section className={style['panel']} aria-labelledby={titleId}>
      <Form onSubmit={() => part.add(list)}>
        <div className={style['heading']}>
          <span id={titleId}>{title}</span>
          {filters.length > 0 && (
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
            name={list}
            state={part.state.pending}
          />
          <Button
            className={style['add']}
            type="submit"
            icon="add"
            iconSize={24}
            viewBox="0 0 24 24"
            aria-label={addLabel}
            title={addLabel}
            disabled={!part.canAdd(list)}
          />
        </div>
      </Form>
      {filters.length ? (
        <ul className={style['list']}>
          {filters.map(mask => (
            <FiltersTableItem key={mask} name={mask} part={part} list={list} />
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
