/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expect, it } from 'vitest';

import { AiScopeObjectType } from '@cloudbeaver/core-sdk';

import { appendScopePage, type AiScopeNode } from './AiScopeResource.js';
import { getScopeSelectionRoots } from './getScopeSelectionRoots.js';
import { isScopeLeaf } from './isScopeLeaf.js';
import { isScopeObject } from './isScopeObject.js';

describe('AI scope nodes', () => {
  const root = 'node://project/datasources/db';
  const schema = root + '/public';
  const table = { id: schema + '/orders', name: 'orders', type: AiScopeObjectType.Table };
  const view = { id: schema + '/revenue', name: 'revenue', type: AiScopeObjectType.View };

  it('uses the extra object only to detect the next page and stops at tables and views', () => {
    const children = new Map<string, AiScopeNode>();
    const first = appendScopePage(children, [table, view], 1);
    expect(first.ids).toEqual([table.id]);
    expect(children.has(view.id)).toBe(false);
    expect(first.hasMore).toBe(true);

    const last = appendScopePage(children, [view], 1);
    expect(last.ids).toEqual([view.id]);
    expect([...children.keys()]).toEqual([table.id, view.id]);
    expect(last.hasMore).toBe(false);
    expect(isScopeLeaf(table)).toBe(true);
    expect(isScopeLeaf(view)).toBe(true);
  });

  it('keeps folders for navigation and restores unloaded selections by path', () => {
    const folder = { id: root + '/folder', name: 'folder', type: AiScopeObjectType.Folder };
    const container = { id: schema, name: 'public', type: AiScopeObjectType.Schema };

    expect(isScopeObject(folder)).toBe(false);
    expect(isScopeObject(container)).toBe(true);
    expect(isScopeLeaf(container)).toBe(false);

    const other = root + '/public%2Farchive/orders';
    const getParents = (id: string) => (id === table.id ? [root, schema] : [root]);
    expect(getScopeSelectionRoots([schema, table.id, other], getParents)).toEqual([schema, other]);
  });
});
