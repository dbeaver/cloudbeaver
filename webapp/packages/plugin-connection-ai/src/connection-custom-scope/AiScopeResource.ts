/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observable, runInAction } from 'mobx';

import { ENodeFeature, EObjectFeature, type NavNode } from '@cloudbeaver/core-navigation-tree';
import { CachedMapResource, isResourceAlias, ResourceKeyUtils, type ResourceKey } from '@cloudbeaver/core-resource';
import { AiScopeObjectType, type Sdk } from '@cloudbeaver/core-sdk';
import { getPathParents } from '@cloudbeaver/core-utils';

import type { IAiScopeDialogPayload } from './IAiScopeDialogPayload.js';

const nodeTypes = {
  [AiScopeObjectType.Folder]: { icon: 'folder', features: [] },
  [AiScopeObjectType.Catalog]: { icon: 'database', features: [ENodeFeature.objectContainer, EObjectFeature.catalog] },
  [AiScopeObjectType.Schema]: { icon: 'schema', features: [ENodeFeature.objectContainer, EObjectFeature.schema] },
  [AiScopeObjectType.Table]: { icon: 'table', features: [EObjectFeature.entity] },
  [AiScopeObjectType.View]: { icon: 'view', features: [EObjectFeature.entity] },
};

function createNode(uri: string, name: string, type: AiScopeObjectType, parentId?: string): NavNode {
  const { icon, features } = nodeTypes[type];
  return {
    uri,
    name,
    parentId,
    objectFeatures: features,
    icon: `platform:/plugin/org.jkiss.dbeaver.model/icons/tree/${icon}.svg`,
    hasChildren: type !== AiScopeObjectType.Table && type !== AiScopeObjectType.View,
    folder: type === AiScopeObjectType.Folder,
    inline: false,
    navigable: true,
    filtered: false,
  };
}

/** A private tree per dialog. Only the AI endpoint supplies its nodes. */
export class AiScopeResource extends CachedMapResource<string, string[]> {
  readonly nodes: Map<string, NavNode>;
  readonly getParents = getPathParents;
  private readonly savedPaths: Set<string>;
  private readonly limits = observable.map<string, number>();

  constructor(
    private readonly getObjects: Sdk['getAiScopeObjects'],
    private readonly scope: IAiScopeDialogPayload,
    private readonly pageSize: number,
  ) {
    super();
    this.savedPaths = new Set(scope.selectedIds.flatMap(id => [...getPathParents(id), id]));
    this.nodes = scope.nodes ?? new Map();
    this.nodes.set(scope.rootId, createNode(scope.rootId, '', AiScopeObjectType.Folder));
  }

  readonly isAllowed = (id: string): boolean =>
    this.scope.allowedIds == null || this.scope.allowedIds.some(parent => id === parent || id.startsWith(parent + '/'));

  isVisible(id: string): boolean {
    return this.isAllowed(id) || !!this.scope.allowedIds?.some(child => child.startsWith(id + '/'));
  }

  getChildren(id: string): string[] {
    return this.get(id)?.slice(0, this.limits.get(id) ?? this.pageSize) ?? [];
  }

  hasMore(id: string): boolean {
    return (this.get(id)?.length ?? 0) > (this.limits.get(id) ?? this.pageSize);
  }

  loadMore(id: string): void {
    runInAction(() => this.limits.set(id, (this.limits.get(id) ?? this.pageSize) + this.pageSize));
  }

  protected async loader(key: ResourceKey<string>): Promise<Map<string, string[]>> {
    if (isResourceAlias(key)) {
      throw new Error('Resource alias is not supported');
    }

    const { dataSourceId, conversationId, rootId } = this.scope;

    await ResourceKeyUtils.forEachAsync(key, async id => {
      const { objects } = await this.getObjects({ dataSourceId, conversationId, parentId: id === rootId ? undefined : id });
      const children = objects
        .filter(node => this.isVisible(node.id))
        .map(node => {
          this.nodes.set(node.id, createNode(node.id, node.name, node.type, id));
          return node.id;
        });

      // The API returns the entire level. Reveal pages containing saved selections on reopen.
      const last = children.findLastIndex(child => this.savedPaths.has(child));

      runInAction(() => {
        if (last >= this.pageSize) {
          this.limits.set(id, Math.ceil((last + 1) / this.pageSize) * this.pageSize);
        }

        this.set(id, children);
      });
    });

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}
