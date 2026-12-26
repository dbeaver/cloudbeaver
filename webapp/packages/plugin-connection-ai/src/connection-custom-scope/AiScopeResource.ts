/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { runInAction } from 'mobx';

import {
  CONNECTION_INFO_PARAM_SCHEMA,
  ConnectionInfoResource,
  isConnectionInfoParamEqual,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { ENodeFeature, EObjectFeature, NavTreeSettingsService, type NavNode } from '@cloudbeaver/core-navigation-tree';
import {
  CachedMapResource,
  CachedResourceOffsetPageKey,
  CachedResourceOffsetPageTargetKey,
  getNextPageOffset,
  getOffsetPageKeyInfo,
  resourceKeyList,
  ResourceKeyUtils,
  type ResourceKey,
  type ResourceKeySimple,
} from '@cloudbeaver/core-resource';
import { AiScopeObjectType, GraphQLService, type GetAiScopeObjectsQuery, type GetAiScopeObjectsQueryVariables } from '@cloudbeaver/core-sdk';
import { getPathParent } from '@cloudbeaver/core-utils';

import { ConnectionInfoAiResource } from '../ConnectionInfoAiResource.js';

type ScopeObject = GetAiScopeObjectsQuery['objects'][number];
type AiScopeKey = Omit<GetAiScopeObjectsQueryVariables, 'offset' | 'limit'>;
export type AiScopeChildren = Map<string, NavNode>;

const NODE_TYPES = {
  [AiScopeObjectType.Folder]: { icon: 'folder', features: [] },
  [AiScopeObjectType.Catalog]: { icon: 'database', features: [ENodeFeature.objectContainer, EObjectFeature.catalog] },
  [AiScopeObjectType.Schema]: { icon: 'schema', features: [ENodeFeature.objectContainer, EObjectFeature.schema] },
  [AiScopeObjectType.Table]: { icon: 'table', features: [EObjectFeature.entity] },
  [AiScopeObjectType.View]: { icon: 'view', features: [EObjectFeature.entity] },
};

export function appendScopePage(children: AiScopeChildren, objects: ScopeObject[], limit: number): { ids: string[]; hasMore: boolean } {
  const ids: string[] = [];

  for (const { uri, name, fullName, type } of objects.slice(0, limit)) {
    const { icon, features } = NODE_TYPES[type];
    ids.push(uri);
    children.set(uri, {
      uri,
      name,
      fullName,
      icon: `platform:/plugin/org.jkiss.dbeaver.model/icons/tree/${icon}.svg`,
      objectFeatures: features,
      hasChildren: type !== AiScopeObjectType.Table && type !== AiScopeObjectType.View,
      folder: type === AiScopeObjectType.Folder,
      inline: false,
      navigable: true,
      filtered: false,
    });
  }

  return { ids, hasMore: objects.length > limit };
}

@injectable(() => [GraphQLService, ConnectionInfoResource, NavTreeSettingsService, ConnectionInfoAiResource])
export class AiScopeResource extends CachedMapResource<AiScopeKey, AiScopeChildren> {
  get childrenLimit(): number {
    return this.navTreeSettingsService.childrenLimit;
  }

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly navTreeSettingsService: NavTreeSettingsService,
    connectionInfoAiResource: ConnectionInfoAiResource,
  ) {
    super();

    connectionInfoResource.onConnectionClose.addHandler(key => this.deleteConnection(key));
    connectionInfoResource.onItemDelete.addHandler(key => this.deleteConnection(key));
    // Chat branches depend on the connection's allowed objects.
    connectionInfoAiResource.onItemUpdate.addHandler(key => this.deleteConnection(key, true));
    // Clearing the connection list on user change does not emit individual deletions.
    connectionInfoResource.onDataUpdate.addHandler(() => {
      if (!connectionInfoResource.keys.length) {
        this.clear();
      }
    });
  }

  getNode(dataSourceId: IConnectionInfoParams, id: string, conversationId?: string): NavNode | undefined {
    return this.get({ dataSourceId, conversationId, parentId: getPathParent(id) })?.get(id);
  }

  async loadChildren(key: AiScopeKey, more: boolean): Promise<void> {
    const target = CachedResourceOffsetPageTargetKey(key);
    const info = more && this.offsetPagination.getPageInfo(CachedResourceOffsetPageKey(0, 0).setParent(target));
    const page = info ? CachedResourceOffsetPageKey(getNextPageOffset(info), this.childrenLimit).setParent(target) : key;

    if (this.getException(page)) {
      await this.refresh(page);
    } else {
      await this.load(page);
    }
  }

  private deleteConnection(key: ResourceKeySimple<IConnectionInfoParams>, chatOnly = false): void {
    const branches = this.keys.filter(
      ({ dataSourceId, conversationId }) =>
        (!chatOnly || conversationId != null) && ResourceKeyUtils.isIntersect(key, dataSourceId, isConnectionInfoParamEqual),
    );

    this.delete(resourceKeyList(branches));
  }

  protected async loader(key: ResourceKey<AiScopeKey>): Promise<Map<AiScopeKey, AiScopeChildren>> {
    const { offset, limit } = getOffsetPageKeyInfo(this, key, undefined, this.childrenLimit);

    await ResourceKeyUtils.forEachAsync(this.aliases.transformToKey(key), async params => {
      // One extra object tells us whether to show Load More on a full page.
      const { objects } = await this.graphQLService.sdk.getAiScopeObjects({ ...params, offset, limit: limit + 1 });

      if (!this.connectionInfoResource.isConnected(params.dataSourceId)) {
        return;
      }

      const target = CachedResourceOffsetPageTargetKey(params);
      const children = this.get(params) ?? new Map<string, NavNode>();

      runInAction(() => {
        if (!offset) {
          children.clear();
          this.metadata.delete(target);
        }

        const { ids, hasMore } = appendScopePage(children, objects, limit);
        this.set(params, children);
        this.offsetPagination.setPage(CachedResourceOffsetPageKey(offset, ids.length).setParent(target), ids, hasMore);
      });
    });

    return this.data;
  }

  override isKeyEqual(first: AiScopeKey, second: AiScopeKey): boolean {
    // Page aliases are stored as strings alongside the branch keys.
    if (typeof first === 'string' || typeof second === 'string') {
      return first === second;
    }

    return (
      first.parentId === second.parentId &&
      first.conversationId === second.conversationId &&
      isConnectionInfoParamEqual(first.dataSourceId, second.dataSourceId)
    );
  }

  protected validateKey(key: AiScopeKey): boolean {
    return CONNECTION_INFO_PARAM_SCHEMA.safeParse(key?.dataSourceId).success;
  }
}
