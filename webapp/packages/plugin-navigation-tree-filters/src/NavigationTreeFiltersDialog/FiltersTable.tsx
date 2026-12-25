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

import type { NavFilterMasks } from '../NavNodeFilters.js';
import styles from './FiltersTable.module.css';
import { FiltersTableItem } from './FiltersTableItem.js';
import type { IFilters } from './useFilters.js';

interface Props {
  title: string;
  model: IFilters;
  list: keyof NavFilterMasks;
}

export const FiltersTable = observer<Props>(function FiltersTable({ title, model, list }) {
  const translate = useTranslate();
  const style = useS(styles);
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const filters = model.part.state[list];
  const addLabel = `${translate('ui_add')} · ${title}`;
  const clearLabel = translate('ui_clear');

  function clear() {
    model.clear(list);
    inputRef.current?.focus();
  }

  return (
    <section className={style['panel']} aria-labelledby={titleId}>
      <Form onSubmit={() => model.add(list)}>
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
            state={model.pending}
            error={!!model.pending[list].trim() && !model.canAdd(list)}
          />
          <Button
            className={style['add']}
            type="submit"
            icon="add"
            iconSize={24}
            viewBox="0 0 24 24"
            aria-label={addLabel}
            title={addLabel}
            disabled={!model.canAdd(list)}
          />
        </div>
      </Form>
      {filters.length ? (
        <ul className={style['list']}>
          {filters.map(mask => (
            <FiltersTableItem key={mask} name={mask} model={model} list={list} />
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
