/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useState } from 'react';

import { ConfirmationDialog, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, type DialogComponentProps, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { getNodeDisplayName, type NavNode, NavNodeInfoResource, ROOT_NODE_PATH } from '@cloudbeaver/core-navigation-tree';
import type { IFormState, ITabData } from '@cloudbeaver/core-ui';

import type { INavFiltersFormProps, INavFiltersFormState } from '../NavFiltersFormService.js';
import type { NavFilterScope } from '../NavNodeFilters.js';
import { NavAllUsersFiltersResource } from '../NavAllUsersFiltersResource.js';
import { type IFilters, useFilters } from './useFilters.js';

export interface INavFiltersPayload {
  node: NavNode;
  userFormState: IFormState<INavFiltersFormState>;
  allUsersFormState: IFormState<INavFiltersFormState>;
  onClose(): void;
}

interface IDialog {
  filtersByScope: INavFiltersFormProps['filtersByScope'];
  model: IFilters;
  scope: NavFilterScope;
  path: string;
  disabled: boolean;
  canApply: boolean;
  select(tab: ITabData<INavFiltersFormProps>): void;
  close(): Promise<void>;
  submit(): Promise<void>;
}

export function useNavFiltersDialog({
  payload: { node, userFormState, allUsersFormState, onClose },
}: DialogComponentProps<INavFiltersPayload>): IDialog {
  const translate = useTranslate();
  const [selected, setSelected] = useState(userFormState.state.scope);
  const notificationService = useService(NotificationService);
  const commonDialogService = useService(CommonDialogService);
  const navNodeInfoResource = useService(NavNodeInfoResource);
  const navAllUsersFiltersResource = useService(NavAllUsersFiltersResource);
  const path = [...navNodeInfoResource.getParents(node.uri), node.uri]
    .filter(id => id !== ROOT_NODE_PATH)
    .map(id => navNodeInfoResource.get(id)?.name)
    .filter(Boolean)
    .join(' › ');

  const user = useFilters(userFormState);
  const allUsers = useFilters(allUsersFormState);
  const filtersByScope = { user, allUsers: navAllUsersFiltersResource.canEdit(node.uri) ? allUsers : undefined };
  const model = filtersByScope[selected] ?? user;
  const { form, part } = model;
  const scope = form.state.scope;

  const disabled = form.isDisabled || !!form.savingPromise;
  const canApply = !disabled && part.isLoaded() && !part.isOutdated() && model.changed && model.editValid;

  async function close() {
    if (disabled) {
      return;
    }

    const dirty = Object.entries(filtersByScope)
      .filter(([, model]) => model?.dirty)
      .map(([key]) => translate(userFormState.service.parts.getTabInfo(key)?.name));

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
    if (!disabled && (tabId === 'user' || (tabId === 'allUsers' && filtersByScope.allUsers))) {
      setSelected(tabId);
    }
  }

  async function submit() {
    if (!canApply || !model.finishEdit()) {
      return;
    }

    if (await form.save()) {
      notificationService.logSuccess({
        title: 'plugin_navigation_tree_filters_applied',
        message: `${getNodeDisplayName(node)} · ${translate(form.service.parts.getTabInfo(scope)?.name)}`,
      });
    }
  }

  return { filtersByScope, model, scope, path, disabled, canApply, select, close, submit };
}
