/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { DATA_CONTEXT_NAV_FILTER_NODE, DATA_CONTEXT_NAV_NODE, ENodeFeature, type NavNode } from '@cloudbeaver/core-navigation-tree';
import type { NavigatorNodeFilter } from '@cloudbeaver/core-sdk';
import { DATA_CONTEXT_MENU } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS, MENU_NAV_TREE_FILTERS_RESET } from '@cloudbeaver/plugin-navigation-tree';

export function getNavFilterNode(context: IDataContextProvider): NavNode | undefined {
  let node = context.get(DATA_CONTEXT_NAV_FILTER_NODE);

  if (context.getOwn(DATA_CONTEXT_MENU) === MENU_NAV_TREE_FILTERS_RESET) {
    node = context.getOwn(DATA_CONTEXT_NAV_NODE);
  } else if (!context.has(DATA_CONTEXT_NAV_FILTER_NODE) && context.has(DATA_CONTEXT_NAV_NODE_ACTIONS)) {
    node = context.get(DATA_CONTEXT_NAV_NODE);
  }

  return node?.features?.includes(ENodeFeature.canFilter) ? node : undefined;
}

export type NavFilterScope = 'user' | 'allUsers';
export type NavFilterMasks = Required<NavigatorNodeFilter>;

export interface INavFilterEdit {
  list: keyof NavFilterMasks;
  mask: string;
  value: string;
}

export function getNavFilterMasks(filter?: NavigatorNodeFilter): NavFilterMasks {
  return { include: [...(filter?.include ?? [])], exclude: [...(filter?.exclude ?? [])] };
}

export function hasNavFilters(filter?: NavFilterMasks): boolean {
  return !!(filter?.include.length || filter?.exclude.length);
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
