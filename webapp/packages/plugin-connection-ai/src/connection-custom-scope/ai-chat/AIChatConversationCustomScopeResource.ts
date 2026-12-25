/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { injectable } from '@cloudbeaver/core-di';
import { CachedMapResource, ResourceKeyUtils, type ResourceKey } from '@cloudbeaver/core-resource';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { AIChatConversationsResource } from '@cloudbeaver/plugin-ai-chat';

@injectable(() => [GraphQLService, AIChatConversationsResource])
export class AIChatConversationCustomScopeResource extends CachedMapResource<string, string[]> {
  constructor(
    private readonly graphQLService: GraphQLService,
    aiChatConversationsResource: AIChatConversationsResource,
  ) {
    super();

    this.sync(aiChatConversationsResource);
    aiChatConversationsResource.onItemDelete.addHandler(this.delete.bind(this));
  }

  protected async loader(key: ResourceKey<string>): Promise<Map<string, string[]>> {
    await ResourceKeyUtils.forEachAsync(this.aliases.transformToKey(key), async conversationId => {
      const { result } = await this.graphQLService.sdk.getChatConversationCustomScope({ conversationId });
      this.set(conversationId, result.settings?.customObjectIds ?? []);
    });

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}
