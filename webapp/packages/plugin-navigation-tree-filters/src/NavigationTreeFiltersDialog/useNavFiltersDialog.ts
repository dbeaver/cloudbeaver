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

import { getNavFiltersFormPart } from '../getNavFiltersFormPart.js';
import type { NavFiltersFormPart } from '../NavFiltersFormPart.js';
import type { INavFiltersFormState } from '../NavFiltersFormService.js';
import type { NavFilterScope } from '../NavNodeFilters.js';

export interface INavFiltersPayload {
  node: NavNode;
  formState: IFormState<INavFiltersFormState>;
  onClose(): void;
}

interface IDialog {
  part: NavFiltersFormPart;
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

  const disabled = formState.isDisabled || !!formState.savingPromise;
  const canApply = !disabled && part.isLoaded() && !part.isOutdated() && part.isCurrentScopeChanged && part.editValid;

  async function confirmDiscard(): Promise<boolean> {
    if (!formState.isChanged) {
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

  async function select(scope: NavFilterScope) {
    if (!disabled && scope !== part.scope && (await confirmDiscard())) {
      part.select(scope);
    }
  }

  async function submit() {
    if (!canApply) {
      return;
    }

    if (await formState.save()) {
      resolveDialog();
    } else if (part.exception) {
      notificationService.logException(part.exception, 'plugin_navigation_tree_filters_submit_fail');
    }
  }

  return { part, path, disabled, canApply, select, close, submit };
}
