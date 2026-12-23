/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConfirmationDialog, useAutoLoad } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, type DialogComponentProps, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { type NavNode, NavNodeInfoResource, ROOT_NODE_PATH } from '@cloudbeaver/core-navigation-tree';
import type { IFormState } from '@cloudbeaver/core-ui';
import { isObjectsEqual } from '@cloudbeaver/core-utils';

import { getNavFiltersFormPart } from '../getNavFiltersFormPart.js';
import type { INavFiltersFormState } from '../NavFiltersFormService.js';
import type { NavFilterScope } from '../NavNodeFilters.js';
import { type IFilterEditor, useFilterEditor } from './useFilterEditor.js';

export interface INavFiltersPayload {
  node: NavNode;
  formState: IFormState<INavFiltersFormState>;
  onClose(): void;
}

interface IDialog {
  editor: IFilterEditor;
  scope: NavFilterScope;
  canEditShared: boolean;
  path: string;
  disabled: boolean;
  canApply: boolean;
  select(scope: NavFilterScope): Promise<void>;
  close(): Promise<void>;
  submit(): Promise<void>;
}

export function useNavFiltersDialog({ resolveDialog, payload: { node, formState, onClose } }: DialogComponentProps<INavFiltersPayload>): IDialog {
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

  const canEditShared = !!part.initialState.shared;
  const { scope } = formState.state;
  const editor = useFilterEditor(part.state[scope]!);

  const disabled = formState.isDisabled || !!formState.savingPromise;
  const changed = !isObjectsEqual(part.initialState[scope], editor.draft);
  const canApply = !disabled && part.isLoaded() && !part.isOutdated() && changed && editor.editValid;

  async function confirmDiscard(): Promise<boolean> {
    if (!changed && !editor.hasPending) {
      return true;
    }

    const { status } = await commonDialogService.open(ConfirmationDialog, {
      title: 'ui_discard_changes',
      message: 'ui_discard_changes_message',
      confirmActionText: 'ui_discard',
      cancelActionText: 'ui_keep_editing',
    });

    return status === DialogueStateResult.Resolved;
  }

  async function close() {
    if (!disabled && (await confirmDiscard())) {
      onClose();
    }
  }

  async function select(nextScope: NavFilterScope) {
    if (!disabled && scope !== nextScope && (await confirmDiscard()) && part.initialState[nextScope]) {
      formState.reset();
      editor.reset();
      formState.setState({ ...formState.state, scope: nextScope });
    }
  }

  async function submit() {
    if (!canApply || !editor.finishEdit()) {
      return;
    }

    if (await formState.save()) {
      resolveDialog();
    } else if (part.exception) {
      notificationService.logException(part.exception, 'plugin_navigation_tree_filters_submit_fail');
    }
  }

  return { editor, scope, canEditShared, path, disabled, canApply, select, close, submit };
}
