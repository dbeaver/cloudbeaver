/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expect, it } from 'vitest';

import { getScopeFilterResult } from './getScopeFilterResult.js';

describe('AI scope search', () => {
  const schema = 'node://project/datasources/db/public';
  const table = `${schema}/orders`;
  const view = `${schema}/revenue`;
  const getParents = (id: string) => (id === schema ? [] : [schema]);

  it('expands the schema for a matching table and hides unrelated views', () => {
    const result = getScopeFilterResult('orders', [{ uri: table, name: 'orders' }], [schema, table, view], getParents);

    expect(result.expanded.has(schema)).toBe(true);
    expect(result.visible.has(table)).toBe(true);
    expect(result.visible.has(view)).toBe(false);
  });

  it('includes children of a matching schema as more pages load', () => {
    const items = [{ uri: schema, name: 'public' }];
    const first = getScopeFilterResult('public', items, [schema, table], getParents);
    const next = getScopeFilterResult('public', items, [schema, table, view], getParents);

    expect(first.visible).toEqual(new Set([schema, table]));
    expect(next.visible).toEqual(new Set([schema, table, view]));
  });
});
