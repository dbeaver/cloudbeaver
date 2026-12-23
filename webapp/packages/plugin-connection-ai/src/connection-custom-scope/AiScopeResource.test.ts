/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expect, it, vi } from 'vitest';

import { AiScopeObjectType, type GetAiScopeObjectsQueryVariables } from '@cloudbeaver/core-sdk';

import { AiScopeResource } from './AiScopeResource.js';
import { getScopeFilterResult } from './getScopeFilterResult.js';
import { getScopeSelectionRoots } from './getScopeSelectionRoots.js';
import { isScopeLeaf } from './isScopeLeaf.js';
import { isScopeObject } from './isScopeObject.js';

const rootId = 'node://project/datasources/db';
const dataSourceId = { projectId: 'project', connectionId: 'db' };
const schema = { id: `${rootId}/public`, name: 'public', type: AiScopeObjectType.Schema };
const folder = { id: `${schema.id}/tables`, name: 'Tables', type: AiScopeObjectType.Folder };
const table = { id: `${folder.id}/orders`, name: 'orders', type: AiScopeObjectType.Table };
const view = { id: `${folder.id}/orders_view`, name: 'orders_view', type: AiScopeObjectType.View };
const scope = { dataSourceId, rootId, title: '', selectedIds: [] };

function getObjects({ parentId }: GetAiScopeObjectsQueryVariables) {
  if (parentId === schema.id) {
    return Promise.resolve({ objects: [folder] });
  }

  if (parentId === folder.id) {
    return Promise.resolve({ objects: [table, view] });
  }

  return Promise.resolve({ objects: [schema] });
}

describe('AiScopeResource', () => {
  it('exposes scope objects as tree nodes and reopens saved paths past the first page', async () => {
    const selectedIds = [view.id, `${folder.id}/missing`];
    const resource = new AiScopeResource(getObjects, { ...scope, selectedIds }, 1);

    await resource.load(rootId);
    await resource.load(schema.id);
    await resource.load(folder.id);

    expect(getScopeSelectionRoots(selectedIds.filter(resource.isAllowed), resource.getParents)).toEqual(selectedIds);
    expect(resource.getChildren(folder.id)).toEqual([table.id, view.id]);
    expect(resource.nodes.get(view.id)).toMatchObject({ uri: view.id, name: view.name, parentId: folder.id });
    expect(isScopeObject(resource.nodes.get(folder.id))).toBe(false);
    expect(isScopeObject(resource.nodes.get(schema.id))).toBe(true);
    expect(isScopeLeaf(resource.nodes.get(schema.id)!)).toBe(false);
    expect(isScopeLeaf(resource.nodes.get(view.id)!)).toBe(true);
  });

  it('pages the cached children without reloading the branch', async () => {
    const load = vi.fn(getObjects);
    const resource = new AiScopeResource(load, scope, 1);

    await resource.load(folder.id);
    expect(resource.getChildren(folder.id)).toEqual([table.id]);
    expect(resource.hasMore(folder.id)).toBe(true);

    resource.loadMore(folder.id);
    await resource.load(folder.id);
    expect(resource.getChildren(folder.id)).toEqual([table.id, view.id]);
    expect(resource.hasMore(folder.id)).toBe(false);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps the existing search results for matching schemas and views', async () => {
    const resource = new AiScopeResource(getObjects, scope, 10);

    await resource.load(rootId);
    await resource.load(schema.id);
    await resource.load(folder.id);

    const items = [...resource.nodes.values()].filter(isScopeObject).map(node => ({ uri: node.uri, name: node.name! }));
    const search = (query: string) => getScopeFilterResult(query, items, resource.nodes.keys(), resource.getParents);

    expect(search('public').visible.has(table.id)).toBe(true);
    expect(search('VIEW').visible.has(table.id)).toBe(false);
    expect(search('VIEW').expanded.has(folder.id)).toBe(true);
  });

  it('limits chat selection to the allowed table and keeps its parents traversable', async () => {
    const load = vi.fn(getObjects);
    const conversationId = 'chat';
    const chat = new AiScopeResource(load, { ...scope, conversationId, allowedIds: [table.id] }, 10);

    expect(await chat.load(rootId)).toEqual([schema.id]);
    expect(load).toHaveBeenCalledWith({ dataSourceId, conversationId, parentId: undefined });
    expect(await chat.load(schema.id)).toEqual([folder.id]);
    expect(await chat.load(folder.id)).toEqual([table.id]);
    expect(load).toHaveBeenCalledWith({ dataSourceId, conversationId, parentId: folder.id });
    expect(chat.isAllowed(schema.id)).toBe(false);
    expect(chat.isAllowed(table.id)).toBe(true);
    expect(chat.isAllowed(view.id)).toBe(false);
  });

  it('isolates an allowed schema and its descendants from an empty scope', async () => {
    const restricted = new AiScopeResource(getObjects, { ...scope, allowedIds: [] }, 10);
    const allowed = new AiScopeResource(getObjects, { ...scope, allowedIds: [schema.id] }, 10);

    expect(await restricted.load(rootId)).toEqual([]);
    expect(await allowed.load(rootId)).toEqual([schema.id]);
    expect(await allowed.load(folder.id)).toEqual([table.id, view.id]);
    expect(allowed.isAllowed(table.id)).toBe(true);
  });
});
