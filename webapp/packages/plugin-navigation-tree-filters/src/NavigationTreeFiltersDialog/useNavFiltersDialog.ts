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

interface IDialog {
  privateFilters: IFilters;
  sharedFilters: IFilters;
  active: IFilters;
  path: string;
  submit(): Promise<void>;
}

export function useNavFiltersDialog(node: NavNode, scope: NavFilterScope, canEditShared: boolean): IDialog {
  const translate = useTranslate();
  const notificationService = useService(NotificationService);
  const navNodeInfoResource = useService(NavNodeInfoResource);
  const path = [...navNodeInfoResource.getParents(node.uri), node.uri]
    .filter(id => id !== ROOT_NODE_PATH)
    .map(id => navNodeInfoResource.get(id)?.name)
    .filter(Boolean)
    .join(' › ');

  const privateFilters = useFilters(node.uri, 'private');
  const sharedFilters = useFilters(canEditShared ? node.uri : null, 'shared');
  const active = scope === 'private' ? privateFilters : sharedFilters;

  async function submit() {
    if (!active.canApply) {
      return;
    }

    try {
      await active.apply();
      const label = translate(scope === 'private' ? 'plugin_navigation_tree_filters_user' : 'plugin_navigation_tree_filters_all_users');

      notificationService.logSuccess({
        title: 'plugin_navigation_tree_filters_applied',
        message: `${getNodeDisplayName(node)} · ${label}`,
      });
    } catch (exception: any) {
      notificationService.logException(exception, 'plugin_navigation_tree_filters_submit_fail');
    }
  }

  return { privateFilters, sharedFilters, active, path, submit };
}
