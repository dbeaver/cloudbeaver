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
  mask: string;
  filterList: IFilterList;
  editor: IFilterEditor;
}

export const FiltersTableItem = observer<Props>(function FiltersTableItem({ mask, filterList, editor }) {
  const style = useS(styles);
  const translate = useTranslate();
  const editLabel = `${translate('ui_edit')} · ${mask}`;
  const removeLabel = `${translate('ui_remove')} · ${mask}`;
  const { activeEdit } = editor;
  const isEditingMask = activeEdit?.listType === filterList.listType && activeEdit.originalMask === mask;
  const hasInvalidEdit = editor.draft === null;

  function startMaskEdit() {
    if (editor.finishMaskEdit()) {
      editor.activeEdit = { listType: filterList.listType, originalMask: mask, editedMask: mask };
    }
  }

  function removeMask() {
    filterList.draftMasks = filterList.masks.filter(item => item !== mask);
  }

  if (isEditingMask) {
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
          value={activeEdit.editedMask}
          aria-invalid={hasInvalidEdit}
          disableSave={hasInvalidEdit}
          controlsPosition="inside"
          onChange={value => {
            activeEdit.editedMask = value;
          }}
          onSave={editor.finishMaskEdit}
          onReject={() => {
            editor.activeEdit = null;
          }}
          simple
          autofocus
        />
      </li>
    );
  }

  return (
    <li className={style['item']}>
      <button type="button" className={style['edit']} aria-label={editLabel} title={editLabel} disabled={hasInvalidEdit} onClick={startMaskEdit}>
        <span className={style['mask']}>{mask}</span>
        <Icon name="edit" viewBox="0 0 13 13" width={16} height={16} />
      </button>
      <ActionIconButton name="cross" viewBox="0 0 24 24" aria-label={removeLabel} title={removeLabel} onClick={removeMask} />
    </li>
  );
});
