/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { ActionIconButton, Icon, InputField, useS, useTranslate } from '@cloudbeaver/core-blocks';

import type { NavFiltersFormPart } from '../NavFiltersFormPart.js';
import type { NavFilterMasks } from '../NavNodeFilters.js';
import styles from './FiltersTableItem.module.css';

interface Props {
  name: string;
  list: keyof NavFilterMasks;
  part: NavFiltersFormPart;
}

export const FiltersTableItem = observer<Props>(function FiltersTableItem({ name, list, part }) {
  const style = useS(styles);
  const translate = useTranslate();
  const editLabel = `${translate('ui_edit')} · ${name}`;
  const removeLabel = `${translate('ui_remove')} · ${name}`;
  const editing = part.state.editing;

  if (editing?.list === list && editing.mask === name) {
    return (
      <li
        className={style['item']}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            part.cancelEdit();
          }
        }}
      >
        <InputField
          className={style['input']}
          aria-label={editLabel}
          name="value"
          state={editing}
          error={!part.editValid}
          aria-invalid={!part.editValid}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              part.finishEdit();
            }
          }}
          autoFocus
        />
        <ActionIconButton
          name="apply"
          viewBox="0 0 12 10"
          title={translate('ui_apply')}
          aria-label={`${translate('ui_apply')} · ${name}`}
          disabled={!part.editValid}
          onClick={part.finishEdit}
        />
        <ActionIconButton
          name="cross"
          viewBox="0 0 24 24"
          title={translate('ui_cancel')}
          aria-label={translate('ui_cancel')}
          onClick={part.cancelEdit}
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
        disabled={!part.editValid}
        onClick={() => part.startEdit(list, name)}
      >
        <span className={style['mask']}>{name}</span>
        <Icon name="edit" viewBox="0 0 13 13" width={16} height={16} />
      </button>
      <ActionIconButton name="cross" viewBox="0 0 24 24" aria-label={removeLabel} title={removeLabel} onClick={() => part.remove(list, name)} />
    </li>
  );
});
