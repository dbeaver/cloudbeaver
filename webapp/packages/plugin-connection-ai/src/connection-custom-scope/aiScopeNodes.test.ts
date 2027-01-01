/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expect, it } from 'vitest';

import { AiScopeObjectType } from '@cloudbeaver/core-sdk';

import { appendScopePage, type AiScopeChildren } from './AiScopeResource.js';
import { getScopeFilterResult } from './getScopeFilterResult.js';
import { getScopeSelectionRoots } from './getScopeSelectionRoots.js';
import { isScopeLeaf } from './isScopeLeaf.js';
import { isScopeObject } from './isScopeObject.js';

describe('AI scope nodes', () => {
  const root = 'node://project/datasources/db';
  const catalog = { uri: root + '/db', name: 'db', fullName: 'db', type: AiScopeObjectType.Catalog };
  const schema = { uri: catalog.uri + '/public', name: 'public', fullName: 'public', type: AiScopeObjectType.Schema };
  const folder = { uri: schema.uri + '/tables', name: 'tables', fullName: 'tables', type: AiScopeObjectType.Folder };
  const table = { uri: schema.uri + '/orders_16389', name: 'orders', fullName: 'public.orders', type: AiScopeObjectType.Table };
  const view = { uri: schema.uri + '/revenue', name: 'revenue', fullName: 'public.revenue', type: AiScopeObjectType.View };

  const getParents = (id: string) => (id === table.uri || id === view.uri ? [schema.uri] : []);

  it('keeps the preview name without loading the schema or parsing the node id', () => {
    const nodes: AiScopeChildren = new Map();
    appendScopePage(nodes, [table], 1);
    expect(nodes.get(table.uri)).toMatchObject({ name: 'orders', fullName: 'public.orders' });
  });

  it('preserves server order and detects a full final page', () => {
    const nodes: AiScopeChildren = new Map();
    const first = appendScopePage(nodes, [view, folder, table], 2);
    expect(first.ids).toEqual([view.uri, folder.uri]);
    expect(nodes.has(table.uri)).toBe(false);
    expect(first.hasMore).toBe(true);

    const last = appendScopePage(nodes, [table, schema], 2);
    expect(last.ids).toEqual([table.uri, schema.uri]);
    expect([...nodes.keys()]).toEqual([view.uri, folder.uri, table.uri, schema.uri]);
    expect(last.hasMore).toBe(false);
  });

  it('allows navigating folders but only selecting database objects', () => {
    const nodes: AiScopeChildren = new Map();
    appendScopePage(nodes, [catalog, schema, folder, table, view], 5);
    expect([...nodes.values()].map(isScopeObject)).toEqual([true, true, false, true, true]);
    expect([...nodes.values()].map(isScopeLeaf)).toEqual([false, false, false, true, true]);
  });

  it('preserves unloaded selections outside a selected schema', () => {
    const other = catalog.uri + '/public%2Farchive/orders';
    expect(getScopeSelectionRoots([schema.uri, table.uri, other], getParents)).toEqual([schema.uri, other]);
  });

  it('expands the schema of a matching table and hides unrelated views during search', () => {
    const result = getScopeFilterResult('orders', [table, view], [schema.uri, table.uri, view.uri], getParents);
    expect(result.expanded.has(schema.uri)).toBe(true);
    expect(result.visible).toEqual(new Set([schema.uri, table.uri]));
  });

  it('includes new pages under a matching schema during search', () => {
    const nodes: AiScopeChildren = new Map();
    appendScopePage(nodes, [table, view], 1);
    const search = () => getScopeFilterResult('public', [schema], nodes.keys(), getParents);
    expect(search().visible).toEqual(new Set([schema.uri, table.uri]));

    appendScopePage(nodes, [view], 1);
    expect(search().visible).toEqual(new Set([schema.uri, table.uri, view.uri]));
  });
});
