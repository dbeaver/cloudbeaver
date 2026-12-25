/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expect, it } from 'vitest';

import { getPathParents } from '@cloudbeaver/core-utils';

import { getScopeFilterResult } from './getScopeFilterResult.js';

describe('AI scope search', () => {
  const schema = 'node://project/datasources/db/Schemas/public';
  const table = `${schema}/Tables/orders`;
  const view = `${schema}/Views/revenue`;
  const loaded = [schema, table, view];

  it('expands the schema for a matching table under a hidden folder', () => {
    const result = getScopeFilterResult('orders', [{ uri: table, name: 'orders' }], loaded, getPathParents);

    expect(result.expanded.has(schema)).toBe(true);
    expect(result.visible.has(table)).toBe(true);
    expect(result.visible.has(view)).toBe(false);
  });

  it('keeps tables and views from different folders under a matching schema', () => {
    const result = getScopeFilterResult('public', [{ uri: schema, name: 'public' }], loaded, getPathParents);

    expect(result.visible.has(table)).toBe(true);
    expect(result.visible.has(view)).toBe(true);
  });
});
