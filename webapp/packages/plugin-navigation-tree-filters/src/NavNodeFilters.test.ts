/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, it } from 'vitest';

import { DataContext } from '@cloudbeaver/core-data-context';
import { DATA_CONTEXT_NAV_FILTER_NODE, DATA_CONTEXT_NAV_NODE, ENodeFeature, type NavNode } from '@cloudbeaver/core-navigation-tree';
import { DATA_CONTEXT_MENU } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_NAV_NODE_ACTIONS, MENU_NAV_TREE_FILTERS_RESET } from '@cloudbeaver/plugin-navigation-tree';

import { getNavFilterDraft, getNavFilterMasks, getNavFilterNode, hasNavFilters, updateNavFilterMask } from './NavNodeFilters.js';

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
    const footer = new DataContext().set(DATA_CONTEXT_NAV_FILTER_NODE, folder, 'footer');

    expect(getNavFilterNode(tree)).toBe(folder);
    expect(getNavFilterNode(footer)).toBe(folder);
    expect(getNavFilterNode(new DataContext(footer))).toBe(folder);
  });

  it('resets the folder in the empty table even when the parent menu has a different target', () => {
    const parent = new DataContext().set(DATA_CONTEXT_NAV_FILTER_NODE, { ...folder, uri: 'node://other' }, 'footer');
    const reset = new DataContext(parent).set(DATA_CONTEXT_MENU, MENU_NAV_TREE_FILTERS_RESET, 'reset').set(DATA_CONTEXT_NAV_NODE, folder, 'reset');

    expect(getNavFilterNode(reset)).toBe(folder);
  });

  it('does not offer navigator filters in cell menus or for unsupported folders', () => {
    const cell = new DataContext().set(DATA_CONTEXT_NAV_NODE, folder, 'cell');
    const footer = new DataContext().set(DATA_CONTEXT_NAV_FILTER_NODE, { ...folder, features: [] }, 'footer');

    expect(getNavFilterNode(cell)).toBeUndefined();
    expect(getNavFilterNode(footer)).toBeUndefined();
  });
});

describe('Navigator filters', () => {
  it('starts with empty masks when the selected scope has no saved filter', () => {
    expect(getNavFilterMasks()).toEqual({ include: [], exclude: [] });
  });

  it('keeps drafts independent of saved masks', () => {
    const saved = { include: ['my%'], exclude: ['private%'] };
    const masks = getNavFilterMasks(saved);

    masks.include.unshift('other%');
    masks.exclude.splice(0, 1, 'internal%');
    expect(saved).toEqual({ include: ['my%'], exclude: ['private%'] });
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

  it('offers reset only for a nonempty filter in the selected scope', () => {
    expect(hasNavFilters(undefined)).toBe(false);
    expect(hasNavFilters(getNavFilterMasks())).toBe(false);
    expect(hasNavFilters(getNavFilterMasks({ include: ['sales%'] }))).toBe(true);
    expect(hasNavFilters(getNavFilterMasks({ exclude: ['tmp%'] }))).toBe(true);
  });
});
