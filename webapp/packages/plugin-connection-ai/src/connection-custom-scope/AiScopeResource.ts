/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  CONNECTION_INFO_PARAM_SCHEMA,
  ConnectionInfoResource,
  isConnectionInfoParamEqual,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import {
  CachedMapResource,
  isResourceAlias,
  resourceKeyList,
  ResourceKeyUtils,
  type ResourceKey,
  type ResourceKeySimple,
} from '@cloudbeaver/core-resource';
import { GraphQLService, type GetAiScopeObjectsQuery, type GetAiScopeObjectsQueryVariables } from '@cloudbeaver/core-sdk';
import { getPathParent } from '@cloudbeaver/core-utils';

export type AiScopeNode = GetAiScopeObjectsQuery['objects'][number];
type AiScopeKey = GetAiScopeObjectsQueryVariables;
type AiScopeChildren = Map<string, AiScopeNode>;

@injectable(() => [GraphQLService, ConnectionInfoResource])
export class AiScopeResource extends CachedMapResource<AiScopeKey, AiScopeChildren> {
  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {
    super();

    connectionInfoResource.onConnectionClose.addHandler(this.deleteConnection.bind(this));
    connectionInfoResource.onItemDelete.addHandler(this.deleteConnection.bind(this));
    // Clearing the connection list on user change does not emit individual deletions.
    connectionInfoResource.onDataUpdate.addHandler(() => {
      if (!connectionInfoResource.keys.length) {
        this.clear();
      }
    });
  }

  getNode(dataSourceId: IConnectionInfoParams, id: string, conversationId?: string): AiScopeNode | undefined {
    const parentId = getPathParent(id);

    // Root children are requested without a parentId.
    return this.get({ dataSourceId, conversationId, parentId })?.get(id) ?? this.get({ dataSourceId, conversationId })?.get(id);
  }

  private deleteConnection(key: ResourceKeySimple<IConnectionInfoParams>): void {
    this.delete(resourceKeyList(this.keys.filter(({ dataSourceId }) => ResourceKeyUtils.isIntersect(key, dataSourceId, isConnectionInfoParamEqual))));
  }

  protected async loader(key: ResourceKey<AiScopeKey>): Promise<Map<AiScopeKey, AiScopeChildren>> {
    if (isResourceAlias(key)) {
      throw new Error('Resource alias is not supported');
    }

    await ResourceKeyUtils.forEachAsync(key, async params => {
      const { objects } = await this.graphQLService.sdk.getAiScopeObjects(params);

      if (this.connectionInfoResource.isConnected(params.dataSourceId)) {
        this.set(params, new Map(objects.map(node => [node.id, node])));
      }
    });

    return this.data;
  }

  override isKeyEqual(first: AiScopeKey, second: AiScopeKey): boolean {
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
