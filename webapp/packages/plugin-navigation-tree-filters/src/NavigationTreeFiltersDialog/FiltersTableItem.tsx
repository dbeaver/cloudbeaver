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

import styles from './FiltersTableItem.module.css';
import type { IFilterEditor } from './useFilterEditor.js';
import type { IFilterList } from './useFilterList.js';

interface Props {
  name: string;
  state: IFilterList;
  editor: IFilterEditor;
}

export const FiltersTableItem = observer<Props>(function FiltersTableItem({ name, state, editor }) {
  const style = useS(styles);
  const translate = useTranslate();
  const editLabel = `${translate('ui_edit')} · ${name}`;
  const removeLabel = `${translate('ui_remove')} · ${name}`;
  const editing = editor.editing;

  function startEdit() {
    if (editor.finishEdit()) {
      editor.editing = { list: state.name, mask: name, value: name };
    }
  }

  function remove() {
    state.changes = state.list.filter(mask => mask !== name);
  }

  if (editing?.list === state.name && editing.mask === name) {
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
          aria-invalid={!editor.draft}
          disableSave={!editor.draft}
          controlsPosition="inside"
          onChange={value => {
            editing.value = value;
          }}
          onSave={editor.finishEdit}
          onReject={() => {
            editor.editing = null;
          }}
          simple
          autofocus
        />
      </li>
    );
  }

  return (
    <li className={style['item']}>
      <button type="button" className={style['edit']} aria-label={editLabel} title={editLabel} disabled={!editor.draft} onClick={startEdit}>
        <span className={style['mask']}>{name}</span>
        <Icon name="edit" viewBox="0 0 13 13" width={16} height={16} />
      </button>
      <ActionIconButton name="cross" viewBox="0 0 24 24" aria-label={removeLabel} title={removeLabel} onClick={remove} />
    </li>
  );
});
