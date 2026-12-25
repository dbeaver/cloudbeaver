/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { ActionIconButton, Icon, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { InlineEditor } from '@cloudbeaver/core-ui';

import type { NavFilterMasks } from '../NavNodeFilters.js';
import styles from './FiltersTableItem.module.css';
import type { IFilters } from './useFilters.js';

interface Props {
  name: string;
  list: keyof NavFilterMasks;
  model: IFilters;
}

export const FiltersTableItem = observer<Props>(function FiltersTableItem({ name, list, model }) {
  const style = useS(styles);
  const translate = useTranslate();
  const editLabel = `${translate('ui_edit')} · ${name}`;
  const removeLabel = `${translate('ui_remove')} · ${name}`;
  const editing = model.editing;

  if (editing?.list === list && editing.mask === name) {
    return (
      <li
        className={style['item']}
        onKeyDownCapture={event => {
          if (event.key === 'Enter' && event.nativeEvent.isComposing) {
            event.stopPropagation();
          }
        }}
      >
        <InlineEditor
          className={style['input']}
          aria-label={editLabel}
          value={editing.value}
          aria-invalid={!model.editValid}
          disableSave={!model.editValid}
          controlsPosition="inside"
          onChange={model.changeEdit}
          onSave={model.finishEdit}
          onReject={model.cancelEdit}
          simple
          autofocus
        />
      </li>
    );
  }

  return (
    <li className={style['item']}>
      <button
        type="button"
        className={style['edit']}
        aria-label={editLabel}
        title={editLabel}
        disabled={!model.editValid}
        onClick={() => model.startEdit(list, name)}
      >
        <span className={style['mask']}>{name}</span>
        <Icon name="edit" viewBox="0 0 13 13" width={16} height={16} />
      </button>
      <ActionIconButton name="cross" viewBox="0 0 24 24" aria-label={removeLabel} title={removeLabel} onClick={() => model.remove(list, name)} />
    </li>
  );
});
