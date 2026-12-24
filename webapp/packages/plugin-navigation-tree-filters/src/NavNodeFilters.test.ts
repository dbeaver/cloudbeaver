/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, it } from 'vitest';

import { DataContext } from '@cloudbeaver/core-data-context';
import { DATA_CONTEXT_NAV_NODE, ENodeFeature, type NavNode } from '@cloudbeaver/core-navigation-tree';
import { DATA_CONTEXT_SUBMENU_ITEM } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS } from '@cloudbeaver/plugin-navigation-tree';

import { TableFiltersMenuItem } from './MENU_NAVIGATION_TREE_FILTERS.js';
import { getFilterResetScopes, getNavFilterDraft, getNavFilterMasks, getNavFilterNode, updateNavFilterMask } from './NavNodeFilters.js';

describe('Navigator filter target', () => {
  const folder: NavNode = {
    uri: 'node://project/databases',
    folder: true,
    features: [ENodeFeature.canFilter],
    hasChildren: true,
    navigable: true,
    filtered: false,
    inline: false,
    objectFeatures: [],
  };

  it('offers the folder filter from the tree menu and both table footers, including nested menus', () => {
    const tree = new DataContext().set(DATA_CONTEXT_NAV_NODE, folder, 'tree').set(DATA_CONTEXT_NAV_NODE_ACTIONS, {}, 'tree');
    const footer = new DataContext().set(DATA_CONTEXT_SUBMENU_ITEM, new TableFiltersMenuItem(folder), 'footer');

    expect(getNavFilterNode(tree)).toBe(folder);
    expect(getNavFilterNode(footer)).toBe(folder);
    expect(getNavFilterNode(new DataContext(footer))).toBe(folder);
  });

  it('does not offer navigator filters in cell menus or for unsupported folders', () => {
    const cell = new DataContext().set(DATA_CONTEXT_NAV_NODE, folder, 'cell');
    const footer = new DataContext().set(DATA_CONTEXT_SUBMENU_ITEM, new TableFiltersMenuItem({ ...folder, features: [] }), 'footer');

    expect(getNavFilterNode(cell)).toBeUndefined();
    expect(getNavFilterNode(footer)).toBeUndefined();
  });
});

describe('Navigator filters', () => {
  it('starts with an empty personal filter even when the connection already has restrictions', () => {
    const filters = getNavFilterMasks({ filter: { exclude: ['private%'] } }, true);

    expect(filters.user).toEqual({ include: [], exclude: [] });
    expect(filters.shared?.exclude).toEqual(['private%']);
  });

  it('keeps both drafts separate from each other and from the saved masks', () => {
    const saved = { userFilter: { include: ['my%'] }, filter: { exclude: ['private%'] } };
    const filters = getNavFilterMasks(saved, true);

    filters.user.include.unshift('other%');
    filters.shared!.exclude.splice(0, 1, 'internal%');
    expect(filters.user).toEqual({ include: ['other%', 'my%'], exclude: [] });
    expect(filters.shared).toEqual({ include: [], exclude: ['internal%'] });
    expect(saved).toEqual({ userFilter: { include: ['my%'] }, filter: { exclude: ['private%'] } });
  });

  it('adds a trimmed mask at the front and prevents duplicate additions', () => {
    expect(updateNavFilterMask(['sales%'], ' hr% ')).toEqual(['hr%', 'sales%']);
    expect(updateNavFilterMask(['sales%'], ' sales% ')).toBeNull();
  });

  it('previews a replacement in place without changing the original list', () => {
    const masks = ['sales%', 'hr%'];
    expect(updateNavFilterMask(masks, '  finance%  ', 'hr%')).toEqual(['sales%', 'finance%']);
    expect(updateNavFilterMask(masks, ' hr% ', 'hr%')).toEqual(masks);
    expect(masks).toEqual(['sales%', 'hr%']);
  });

  it('previews an unfinished edit only in the selected list and drops it on cancel', () => {
    const filters = { include: ['sales%'], exclude: ['hr%', 'tmp%'] };
    const draft = getNavFilterDraft(filters, { list: 'exclude', mask: 'hr%', value: ' private% ' });

    expect(draft).toEqual({ include: ['sales%'], exclude: ['private%', 'tmp%'] });
    expect(getNavFilterDraft(filters, null)).toEqual({ include: ['sales%'], exclude: ['hr%', 'tmp%'] });
  });

  it('blocks applying a duplicate inline edit even after the other list has changed', () => {
    const filters = { include: ['sales%', 'hr%'], exclude: ['tmp%'] };

    expect(getNavFilterDraft(filters, { list: 'include', mask: 'sales%', value: ' hr% ' })).toBeNull();
    expect(filters).toEqual({ include: ['sales%', 'hr%'], exclude: ['tmp%'] });
  });

  it('rejects empty and duplicate edits without losing other changes', () => {
    const masks = ['tmp%', 'test%'];

    for (const invalid of ['  ', ' test% ']) {
      expect(updateNavFilterMask(masks, invalid, 'tmp%')).toBeNull();
    }

    expect(masks).toEqual(['tmp%', 'test%']);
  });

  it('does not expose shared masks or shared reset without permission', () => {
    const saved = { filter: { include: ['public%'] } };
    expect(getNavFilterMasks(saved, false).shared).toBeUndefined();
    expect(getFilterResetScopes(getNavFilterMasks(saved, false))).toEqual([]);
    expect(getFilterResetScopes(getNavFilterMasks({ ...saved, userFilter: { exclude: ['tmp%'] } }, false))).toEqual(['user']);
  });

  it('offers resets only for nonempty filters defined on the selected node', () => {
    const filter = { exclude: ['tmp%'] };
    const userFilter = { include: ['sales%'] };

    expect(getFilterResetScopes(getNavFilterMasks({}, true))).toEqual([]);
    expect(getFilterResetScopes(getNavFilterMasks({ filter, userFilter: { include: [] } }, true))).toEqual(['shared']);
    expect(getFilterResetScopes(getNavFilterMasks({ userFilter }, true))).toEqual(['user']);
    expect(getFilterResetScopes(getNavFilterMasks({ filter, userFilter }, true))).toEqual(['user', 'shared']);
  });
});
