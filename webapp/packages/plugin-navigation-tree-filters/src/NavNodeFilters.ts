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
import { DATA_CONTEXT_SUBMENU_ITEM, type IMenuSubMenuItem } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS } from '@cloudbeaver/plugin-navigation-tree';

import { TableFiltersMenuItem } from './MENU_NAVIGATION_TREE_FILTERS.js';

export function canFilter(node?: NavNode): node is NavNode {
  return !!node?.features?.includes(ENodeFeature.canFilter);
}

export function createTableFiltersMenuItem(node?: NavNode): IMenuSubMenuItem | undefined {
  return canFilter(node) ? new TableFiltersMenuItem(node) : undefined;
}

export function getNavFilterNode(context: IDataContextProvider): NavNode | undefined {
  const item = context.get(DATA_CONTEXT_SUBMENU_ITEM);

  if (item instanceof TableFiltersMenuItem) {
    return canFilter(item.node) ? item.node : undefined;
  }

  const node = context.get(DATA_CONTEXT_NAV_NODE);

  return context.has(DATA_CONTEXT_NAV_NODE_ACTIONS) && canFilter(node) ? node : undefined;
}

export type NavFilterScope = 'user' | 'shared';
export type NavFilterMasks = Required<NavigatorNodeFilter>;
export type SavedNodeFilters = GetNavNodeFiltersQuery['navNodeInfo'];

export interface INavFilterEdit {
  list: keyof NavFilterMasks;
  mask: string;
  value: string;
}

function copyMasks(filter?: NavigatorNodeFilter): NavFilterMasks {
  return { include: [...(filter?.include ?? [])], exclude: [...(filter?.exclude ?? [])] };
}

export function getFilterResetScopes(saved: SavedNodeFilters, canEditShared: boolean): NavFilterScope[] {
  const scopes: NavFilterScope[] = [];

  if (saved.userFilter?.include?.length || saved.userFilter?.exclude?.length) {
    scopes.push('user');
  }

  if (canEditShared && (saved.filter?.include?.length || saved.filter?.exclude?.length)) {
    scopes.push('shared');
  }

  return scopes;
}

export interface INavFilterMasksByScope {
  user: NavFilterMasks;
  shared?: NavFilterMasks;
}

export function getNavFilterMasks(saved: SavedNodeFilters, canEditShared: boolean): INavFilterMasksByScope {
  return {
    user: copyMasks(saved.userFilter),
    shared: canEditShared ? copyMasks(saved.filter) : undefined,
  };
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
