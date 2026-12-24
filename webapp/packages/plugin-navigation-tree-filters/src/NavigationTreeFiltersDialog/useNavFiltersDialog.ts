/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { runInAction } from 'mobx';
import { useState } from 'react';

import { ConfirmationDialog, useAutoLoad, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, type DialogComponentProps, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { type NavNode, NavNodeInfoResource, ROOT_NODE_PATH } from '@cloudbeaver/core-navigation-tree';
import type { IFormState, ITabData } from '@cloudbeaver/core-ui';

import { getNavFiltersFormPart } from '../getNavFiltersFormPart.js';
import type { INavFiltersFormProps, INavFiltersFormState } from '../NavFiltersFormService.js';
import type { NavFilterScope } from '../NavNodeFilters.js';
import { type IFilterEditor, useFilterEditor } from './useFilterEditor.js';

export interface INavFiltersPayload {
  node: NavNode;
  formState: IFormState<INavFiltersFormState>;
  onClose(): void;
}

interface IDialog {
  editors: INavFiltersFormProps['editors'];
  editor: IFilterEditor;
  scope: NavFilterScope;
  path: string;
  disabled: boolean;
  canApply: boolean;
  applied: boolean;
  select(tab: ITabData<INavFiltersFormProps>): void;
  close(): Promise<void>;
  submit(): Promise<void>;
}

export function useNavFiltersDialog({ payload: { node, formState, onClose } }: DialogComponentProps<INavFiltersPayload>): IDialog {
  const translate = useTranslate();
  const [selected, setSelected] = useState(formState.state.scope);
  const [applied, setApplied] = useState(false);
  const commonDialogService = useService(CommonDialogService);
  const notificationService = useService(NotificationService);
  const navNodeInfoResource = useService(NavNodeInfoResource);
  const path = [...navNodeInfoResource.getParents(node.uri), node.uri]
    .filter(id => id !== ROOT_NODE_PATH)
    .map(id => navNodeInfoResource.get(id)?.name)
    .filter(Boolean)
    .join(' › ');

  const part = getNavFiltersFormPart(formState);
  useAutoLoad(useNavFiltersDialog, part);

  const user = useFilterEditor(part.initialState.user);
  const shared = useFilterEditor(part.initialState.shared);
  const editors = { user, shared: part.initialState.shared ? shared : undefined };
  const scope = editors[selected] ? selected : 'user';
  const editor = editors[scope] ?? user;

  const disabled = formState.isDisabled || !!formState.savingPromise;
  const canApply = !disabled && part.isLoaded() && !part.isOutdated() && editor.changed && editor.editValid;

  async function close() {
    if (disabled) {
      return;
    }

    const dirty = Object.entries(editors)
      .filter(([, editor]) => editor?.dirty)
      .map(([key]) => translate(formState.service.parts.getTabInfo(key)?.name));

    if (dirty.length) {
      const { status } = await commonDialogService.open(ConfirmationDialog, {
        title: 'ui_discard_changes',
        subTitle: dirty.join(' · '),
        message: 'ui_discard_changes_message',
        confirmActionText: 'ui_discard',
        cancelActionText: 'ui_keep_editing',
      });

      if (status !== DialogueStateResult.Resolved) {
        return;
      }
    }

    onClose();
  }

  function select({ tabId }: ITabData<INavFiltersFormProps>) {
    if (!disabled && (tabId === 'user' || (tabId === 'shared' && editors.shared))) {
      setApplied(false);
      setSelected(tabId);
    }
  }

  async function submit() {
    if (!canApply || !editor.finishEdit()) {
      return;
    }

    runInAction(() => {
      formState.setState({ ...formState.state, scope });
      part.state[scope] = editor.filters;
    });

    setApplied(false);

    if (await formState.save()) {
      editor.markApplied();
      setApplied(true);
    } else if (part.exception) {
      notificationService.logException(part.exception, 'plugin_navigation_tree_filters_submit_fail');
    }
  }

  return { editors, editor, scope, path, disabled, canApply, applied, select, close, submit };
}
