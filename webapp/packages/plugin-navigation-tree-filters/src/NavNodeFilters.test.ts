/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, it } from 'vitest';

import { getNavFilterDraft, getNavFilterMasks, hasNavFilters, updateNavFilterMask } from './NavNodeFilters.js';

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
    const draft = getNavFilterDraft(filters, { listType: 'exclude', originalMask: 'hr%', editedMask: ' private% ' });

    expect(draft).toEqual({ include: ['sales%'], exclude: ['private%', 'tmp%'] });
    expect(getNavFilterDraft(filters, null)).toEqual({ include: ['sales%'], exclude: ['hr%', 'tmp%'] });
  });

  it('edits only the selected list when both lists contain the same mask', () => {
    const saved = { include: ['sales%'], exclude: ['sales%'] };
    const draft = getNavFilterDraft(saved, { listType: 'exclude', originalMask: 'sales%', editedMask: 'sales_old%' });

    expect(draft).toEqual({ include: ['sales%'], exclude: ['sales_old%'] });
    expect(saved.exclude).toEqual(['sales%']);
  });

  it('blocks applying a duplicate inline edit even after the other list has changed', () => {
    const filters = { include: ['sales%', 'hr%'], exclude: ['tmp%'] };

    expect(getNavFilterDraft(filters, { listType: 'include', originalMask: 'sales%', editedMask: ' hr% ' })).toBeNull();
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
