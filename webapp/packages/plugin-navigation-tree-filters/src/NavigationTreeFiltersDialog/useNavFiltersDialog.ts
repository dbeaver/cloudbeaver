/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { getNodeDisplayName, type NavNode, NavNodeInfoResource, ROOT_NODE_PATH } from '@cloudbeaver/core-navigation-tree';

import type { NavFilterScope } from '../NavNodeFilters.js';
import { type IFilters, useFilters } from './useFilters.js';

interface INavFiltersDialog {
  privateFilters: IFilters;
  sharedFilters: IFilters;
  activeFilters: IFilters;
  displayPath: string;
  applyFilters(): Promise<void>;
}

export function useNavFiltersDialog(node: NavNode, scope: NavFilterScope, canEditShared: boolean): INavFiltersDialog {
  const translate = useTranslate();
  const notificationService = useService(NotificationService);
  const navNodeInfoResource = useService(NavNodeInfoResource);
  const displayPath = [...navNodeInfoResource.getParents(node.uri), node.uri]
    .filter(id => id !== ROOT_NODE_PATH)
    .map(id => navNodeInfoResource.get(id)?.name)
    .filter(Boolean)
    .join(' › ');

  const privateFilters = useFilters(node.uri, 'private');
  const sharedFilters = useFilters(canEditShared ? node.uri : null, 'shared');
  const activeFilters = scope === 'private' ? privateFilters : sharedFilters;

  async function applyFilters() {
    if (!activeFilters.canApply) {
      return;
    }

    try {
      await activeFilters.apply();
      const scopeLabel = translate(scope === 'private' ? 'plugin_navigation_tree_filters_user' : 'plugin_navigation_tree_filters_all_users');

      notificationService.logSuccess({
        title: 'plugin_navigation_tree_filters_applied',
        message: `${getNodeDisplayName(node)} · ${scopeLabel}`,
      });
    } catch (exception: any) {
      notificationService.logException(exception, 'plugin_navigation_tree_filters_submit_fail');
    }
  }

  return { privateFilters, sharedFilters, activeFilters, displayPath, applyFilters };
}
