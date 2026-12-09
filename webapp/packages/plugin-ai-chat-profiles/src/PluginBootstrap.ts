/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { Executor, ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { AIChatConversationsService, AIChatMessageService, MessageSendExecutorData } from '@cloudbeaver/plugin-ai-chat';
import type { AIProfileCredentialsService, AIProfilesResource } from '@cloudbeaver/plugin-ai-profiles';
import { CachedMapAllKey, getCachedMapResourceLoaderState } from '@cloudbeaver/core-resource';

import type { AIChatConversationProfileService } from './AIChatConversationProfileService.js';

const AIChatConversationProfile = importLazyComponent(() => import('./AIChatConversationProfile.js').then(m => m.AIChatConversationProfile));

export class PluginBootstrap extends Bootstrap {
  private readonly checkCredentials = new Executor<MessageSendExecutorData>();
  private readonly onCheckCredentials = this.restoreProfileAndCheckCredentials.bind(this);

  constructor(
    private readonly aiChatConversationsService: AIChatConversationsService,
    private readonly aiChatConversationProfileService: AIChatConversationProfileService,
    private readonly aiChatMessageService: AIChatMessageService,
    private readonly aiProfileCredentialsService: AIProfileCredentialsService,
    private readonly aiProfilesResource: AIProfilesResource,
  ) {
    super();
  }

  override register(): void {
    this.aiChatConversationsService.menuSections.add(
      AIChatConversationProfile,
      1,
      () => this.aiProfilesResource.values.length === 0,
      () => [getCachedMapResourceLoaderState(this.aiProfilesResource, () => CachedMapAllKey)],
    );

    this.checkCredentials.addHandler(this.onCheckCredentials);
    this.aiChatMessageService.onMessageSend.before(this.checkCredentials);
  }

  releaseListeners(): void {
    this.aiChatMessageService.onMessageSend.removeBefore(this.checkCredentials);
    this.checkCredentials.removeHandler(this.onCheckCredentials);
  }

  private async restoreProfileAndCheckCredentials(
    { stage, data }: MessageSendExecutorData,
    contexts: IExecutionContextProvider<MessageSendExecutorData>,
  ): Promise<void> {
    if (stage !== 'before') {
      return;
    }

    const profile = await this.aiChatConversationProfileService.restoreConversationProfile(data.conversationId);

    if (profile && this.aiProfileCredentialsService.isRequired(profile)) {
      const result = await this.aiProfileCredentialsService.open(profile.id);

      if (result?.status !== DialogueStateResult.Resolved) {
        ExecutorInterrupter.interrupt(contexts);
      }
    }
  }
}
