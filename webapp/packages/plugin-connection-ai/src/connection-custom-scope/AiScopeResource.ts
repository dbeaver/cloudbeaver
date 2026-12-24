/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { CONNECTION_INFO_PARAM_SCHEMA, isConnectionInfoParamEqual } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { CachedMapResource, isResourceAlias, ResourceKeyUtils, type ResourceKey } from '@cloudbeaver/core-resource';
import { GraphQLService, type GetAiScopeObjectsQuery, type GetAiScopeObjectsQueryVariables } from '@cloudbeaver/core-sdk';

export type AiScopeNode = GetAiScopeObjectsQuery['objects'][number];
type AiScopeKey = GetAiScopeObjectsQueryVariables;
type AiScopeChildren = Map<string, AiScopeNode>;

@injectable(() => [GraphQLService])
export class AiScopeResource extends CachedMapResource<AiScopeKey, AiScopeChildren> {
  constructor(private readonly graphQLService: GraphQLService) {
    super();
  }

  protected async loader(key: ResourceKey<AiScopeKey>): Promise<Map<AiScopeKey, AiScopeChildren>> {
    if (isResourceAlias(key)) {
      throw new Error('Resource alias is not supported');
    }

    await ResourceKeyUtils.forEachAsync(key, async params => {
      const { objects } = await this.graphQLService.sdk.getAiScopeObjects(params);
      this.set(params, new Map(objects.map(node => [node.id, node])));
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
