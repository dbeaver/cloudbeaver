/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { DATA_CONTEXT_NAV_NODE, ENodeFeature, type NavNode } from '@cloudbeaver/core-navigation-tree';
import type { GetNavNodeFiltersQuery, NavigatorNodeFilter } from '@cloudbeaver/core-sdk';
import { DATA_CONTEXT_MENU, DATA_CONTEXT_SUBMENU_ITEM, type IMenuSubMenuItem } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS, MENU_NAV_TREE_FILTERS_RESET } from '@cloudbeaver/plugin-navigation-tree';

import { TableFiltersMenuItem } from './MENU_NAVIGATION_TREE_FILTERS.js';

export function canFilter(node?: NavNode): node is NavNode {
  return !!node?.features?.includes(ENodeFeature.canFilter);
}

export function createTableFiltersMenuItem(node?: NavNode): IMenuSubMenuItem | undefined {
  return canFilter(node) ? new TableFiltersMenuItem(node) : undefined;
}

export function getNavFilterNode(context: IDataContextProvider): NavNode | undefined {
  if (context.getOwn(DATA_CONTEXT_MENU) === MENU_NAV_TREE_FILTERS_RESET) {
    const node = context.getOwn(DATA_CONTEXT_NAV_NODE);
    return canFilter(node) ? node : undefined;
  }

  const item = context.get(DATA_CONTEXT_SUBMENU_ITEM);

  if (item instanceof TableFiltersMenuItem) {
    return canFilter(item.node) ? item.node : undefined;
  }

  const node = context.get(DATA_CONTEXT_NAV_NODE);

  return context.has(DATA_CONTEXT_NAV_NODE_ACTIONS) && canFilter(node) ? node : undefined;
}

export type NavFilterScope = 'user' | 'shared';
export type NavFilterMasks = Required<NavigatorNodeFilter>;

export interface INavFilterEdit {
  list: keyof NavFilterMasks;
  mask: string;
  value: string;
}

function copyMasks(filter?: NavigatorNodeFilter): NavFilterMasks {
  return { include: [...(filter?.include ?? [])], exclude: [...(filter?.exclude ?? [])] };
}

export interface INavFilterMasksByScope {
  user: NavFilterMasks;
  shared?: NavFilterMasks;
}

export function getNavFilterMasks(saved: GetNavNodeFiltersQuery['navNodeInfo'], canEditShared: boolean): INavFilterMasksByScope {
  return {
    user: copyMasks(saved.userFilter),
    shared: canEditShared ? copyMasks(saved.filter) : undefined,
  };
}

export function getFilterResetScopes({ user, shared }: INavFilterMasksByScope): NavFilterScope[] {
  const scopes: NavFilterScope[] = [];

  if (user.include.length || user.exclude.length) {
    scopes.push('user');
  }

  if (shared && (shared.include.length || shared.exclude.length)) {
    scopes.push('shared');
  }

  return scopes;
}

export function getValidMask(masks: readonly string[], value: string, previous?: string): string | null {
  const mask = value.trim();
  return mask && (mask === previous || !masks.includes(mask)) ? mask : null;
}

export function updateNavFilterMask(masks: readonly string[], value: string, previous?: string): string[] | null {
  const mask = getValidMask(masks, value, previous);

  if (!mask) {
    return null;
  }

  if (previous === undefined) {
    return [mask, ...masks];
  }

  return masks.map(item => (item === previous ? mask : item));
}

export function getNavFilterDraft(filters: NavFilterMasks, edit: INavFilterEdit | null): NavFilterMasks | null {
  if (!edit) {
    return filters;
  }

  const { list, mask, value } = edit;
  const masks = updateNavFilterMask(filters[list], value, mask);

  return masks && { ...filters, [list]: masks };
}
