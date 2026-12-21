/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { Executor, ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { AIChatConversationsService, AIChatMessageService, messageSendIsCurrent, type MessageSendExecutorData } from '@cloudbeaver/plugin-ai-chat';
import { AIProfileCredentialsService, AIProfilesResource } from '@cloudbeaver/plugin-ai-profiles';

import { AIChatConversationProfileService } from './AIChatConversationProfileService.js';

const AIChatConversationProfile = importLazyComponent(() => import('./AIChatConversationProfile.js').then(m => m.AIChatConversationProfile));

@injectable(() => [
  AIChatConversationsService,
  AIChatConversationProfileService,
  AIChatMessageService,
  AIProfileCredentialsService,
  AIProfilesResource,
])
export class PluginBootstrap extends Bootstrap {
  private readonly checkCredentials = new Executor<MessageSendExecutorData>();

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
      () => [this.aiProfilesResource.loaderState()],
    );

    this.checkCredentials.addHandler(this.restoreProfileAndCheckCredentials.bind(this));
    this.aiChatMessageService.onMessageSend.before(this.checkCredentials);
  }

  protected override dispose(): void {
    this.aiChatMessageService.onMessageSend.removeBefore(this.checkCredentials);
  }

  private async restoreProfileAndCheckCredentials(
    { stage, data }: MessageSendExecutorData,
    contexts: IExecutionContextProvider<MessageSendExecutorData>,
  ): Promise<void> {
    if (stage !== 'before') {
      return;
    }

    const current = contexts.getContext(messageSendIsCurrent);
    const profile = await this.aiChatConversationProfileService.restoreConversationProfile(data.conversationId, current);

    if (current() && profile && this.aiProfileCredentialsService.isRequired(profile)) {
      const result = await this.aiProfileCredentialsService.open(profile.id);

      if (result?.status !== DialogueStateResult.Resolved) {
        ExecutorInterrupter.interrupt(contexts);
      }
    }
  }
}
