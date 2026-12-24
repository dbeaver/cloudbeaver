/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { isConnectionInfoParamEqual } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NavTreeSettingsService } from '@cloudbeaver/core-navigation-tree';
import { CachedMapResource, isResourceAlias, ResourceKeyUtils, type ResourceKey } from '@cloudbeaver/core-resource';
import { GraphQLService, type GetAiScopeObjectsQuery, type GetAiScopeObjectsQueryVariables } from '@cloudbeaver/core-sdk';

export type AiScopeNode = GetAiScopeObjectsQuery['objects'][number];
type AiScopeKey = GetAiScopeObjectsQueryVariables;

interface IAiScopeBranch {
  objects: Map<string, AiScopeNode>;
  limit: number;
}

@injectable(() => [GraphQLService, NavTreeSettingsService])
export class AiScopeResource extends CachedMapResource<AiScopeKey, IAiScopeBranch> {
  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly navTreeSettingsService: NavTreeSettingsService,
  ) {
    super();
  }

  loadMore(key: AiScopeKey, count: number): void {
    const branch = this.get(key);

    if (branch) {
      branch.limit = count + this.navTreeSettingsService.childrenLimit;
    }
  }

  protected async loader(key: ResourceKey<AiScopeKey>): Promise<Map<AiScopeKey, IAiScopeBranch>> {
    if (isResourceAlias(key)) {
      throw new Error('Resource alias is not supported');
    }

    await ResourceKeyUtils.forEachAsync(key, async params => {
      const { objects } = await this.graphQLService.sdk.getAiScopeObjects(params);
      this.set(params, {
        objects: new Map(objects.map(node => [node.id, node])),
        limit: this.navTreeSettingsService.childrenLimit,
      });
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
    return typeof key?.dataSourceId?.projectId === 'string' && typeof key.dataSourceId.connectionId === 'string';
  }
}
