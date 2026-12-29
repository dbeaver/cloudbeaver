/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConfirmationDialog, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { getNodeDisplayName, type NavNode } from '@cloudbeaver/core-navigation-tree';

import type { NavFilterScope } from '../NavNodeFilters.js';
import { type IFilters, useFilters } from './useFilters.js';

interface INavFiltersDialog {
  privateFilters: IFilters;
  sharedFilters: IFilters;
  activeFilters: IFilters;
  applyFilters(): Promise<void>;
  close(): Promise<void>;
}

export function useNavFiltersDialog(node: NavNode, scope: NavFilterScope, canEditShared: boolean, onClose: () => void): INavFiltersDialog {
  const translate = useTranslate();
  const commonDialogService = useService(CommonDialogService);
  const notificationService = useService(NotificationService);

  const privateFilters = useFilters(node.uri, 'private');
  const sharedFilters = useFilters(canEditShared ? node.uri : null, 'shared');
  const activeFilters = scope === 'private' ? privateFilters : sharedFilters;

  async function applyFilters() {
    try {
      if (!(await activeFilters.apply())) {
        return;
      }

      const scopeLabel = translate(scope === 'private' ? 'plugin_navigation_tree_filters_private' : 'plugin_navigation_tree_filters_shared');

      notificationService.logSuccess({
        title: 'plugin_navigation_tree_filters_applied',
        message: `${getNodeDisplayName(node)} · ${scopeLabel}`,
      });
    } catch (exception: any) {
      notificationService.logException(exception, 'plugin_navigation_tree_filters_submit_fail');
    }
  }

  async function close() {
    const changedTabs: string[] = [];

    if (!privateFilters.isSaved) {
      changedTabs.push(translate('plugin_navigation_tree_filters_private'));
    }

    if (canEditShared && !sharedFilters.isSaved) {
      changedTabs.push(translate('plugin_navigation_tree_filters_shared'));
    }

    if (changedTabs.length) {
      const { status } = await commonDialogService.open(ConfirmationDialog, {
        title: 'ui_discard_changes',
        subTitle: changedTabs.join(' · '),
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

  return { privateFilters, sharedFilters, activeFilters, applyFilters, close };
}
