/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { comparer, computed, makeObservable, observable, reaction, toJS, type IReactionDisposer } from 'mobx';

import { Disposable, injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { isDefined } from '@dbeaver/js-helpers';
import { type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { ExecutionContext, Executor, ExecutorInterrupter } from '@cloudbeaver/core-executor';

import {
  AIChatConversationsResource,
  ChatConversationConnectionKey,
  compareConversations,
  type AIChatConversationConfig,
  type AIChatConversationInfo,
} from './AIChatConversationsResource.js';
import { AIChatContextService } from '../AIChatContext/AIChatContextService.js';
import { EAIConversationPromptGeneratorId } from '../../EAIConversationPromptGeneratorId.js';
import { AIChatMessagesResource } from '../AIChatMessage/AIChatMessagesResource.js';
import { conversationConfigContext } from './conversationConfigContext.js';
import { AIChatService } from '../AIChatService.js';

type NewConversationExecutorData = { stage: 'before'; data: IConnectionInfoParams | null } | { stage: 'after'; data: AIChatConversationInfo };

type CancelConversationExecutorData = { stage: 'before' | 'after'; data: { conversationId: string } };

type CreateConversationExecutorData =
  | { stage: 'before'; data: { key: IConnectionInfoParams | null; generatorId?: EAIConversationPromptGeneratorId; config: AIChatConversationConfig } }
  | { stage: 'after'; data: AIChatConversationInfo };

export interface IAIChatConversationMenuProps {
  conversation: AIChatConversationInfo;
}

@injectable(() => [AIChatContextService, AIChatConversationsResource, AIChatMessagesResource, AIChatService, NotificationService])
export class AIChatConversationsService extends Disposable {
  readonly menuSections = new PlaceholderContainer<IAIChatConversationMenuProps>();
  readonly onNewConversation: Executor<NewConversationExecutorData>;
  readonly onCancelConversation: Executor<CancelConversationExecutorData>;
  readonly onCreateConversation: Executor<CreateConversationExecutorData>;

  get defaultConversation(): AIChatConversationInfo | null {
    const conversations = this.aiChatConversationsResource.get(ChatConversationConnectionKey(this.connectionKey));
    const sorted = conversations.filter(isDefined).sort(compareConversations);

    return sorted[0] ?? null;
  }

  get currentConversationId(): string | null {
    return this.conversationId ?? this.defaultConversation?.id ?? null;
  }

  get processing(): boolean {
    const conversationId = this.currentConversationId;

    if (conversationId) {
      const conversation = this.aiChatConversationsResource.get(conversationId);
      return conversation?.waitingForResponse ?? false;
    }

    return false;
  }

  private get connectionKey(): IConnectionInfoParams | undefined {
    return this.aiChatContextService.currentContext?.connectionKey;
  }

  private conversationId: string | null;
  private reactionDisposer: IReactionDisposer | null = null;

  constructor(
    private readonly aiChatContextService: AIChatContextService,
    private readonly aiChatConversationsResource: AIChatConversationsResource,
    private readonly aiChatMessagesResource: AIChatMessagesResource,
    private readonly aiChatService: AIChatService,
    private readonly notificationService: NotificationService,
  ) {
    super();

    this.onNewConversation = new Executor();
    this.onCancelConversation = new Executor();
    this.onCreateConversation = new Executor();
    this.conversationId = null;

    this.aiChatConversationsResource.onItemDelete.addHandler(conversationId => {
      if (this.conversationId === conversationId) {
        this.resetConversation();
      }
    });

    makeObservable<this, 'conversationId' | 'connectionKey'>(this, {
      connectionKey: computed.struct,
      conversationId: observable.ref,
      currentConversationId: computed,
      defaultConversation: computed,
      processing: computed,
    });
  }

  startSynchronization(): void {
    this.reactionDisposer?.();
    this.reactionDisposer = reaction(
      () => [this.aiChatService.isActive, this.connectionKey] as const,
      ([active, key], previous) => {
        if (previous && key !== previous[1]) {
          this.resetConversation();
        }

        if (active) {
          this.ensureConversation().catch((exception: Error) => {
            this.notificationService.logException(exception, 'plugin_ai_chat_conversation_initialization_failed');
          });
        }
      },
      { fireImmediately: true, equals: comparer.shallow },
    );
  }

  stopSynchronization(): void {
    this.reactionDisposer?.();
    this.reactionDisposer = null;
    this.resetConversation();
  }

  override dispose(): void {
    this.stopSynchronization();
  }

  selectConversation(conversationId: string | null): void {
    if (this.conversationId !== conversationId) {
      this.conversationId = conversationId;
    }
  }

  async deleteConversation(conversationId: string): Promise<void> {
    await this.aiChatConversationsResource.deleteConversation(conversationId);
  }

  async cancelConversation(conversationId: string): Promise<void> {
    const contexts = await this.onCancelConversation.execute({ stage: 'before', data: { conversationId } });

    if (ExecutorInterrupter.isInterrupted(contexts)) {
      return;
    }

    await this.aiChatConversationsResource.cancelConversation(conversationId);

    await this.onCancelConversation.execute({ stage: 'after', data: { conversationId } });
  }

  async updateConversation(conversationId: string, config: AIChatConversationConfig): Promise<AIChatConversationInfo> {
    const conversation = await this.aiChatConversationsResource.updateConversation(conversationId, config);
    return conversation;
  }

  async createConversation(
    key: IConnectionInfoParams | null,
    generatorId?: EAIConversationPromptGeneratorId,
    config: AIChatConversationConfig = {},
  ): Promise<AIChatConversationInfo> {
    const data: CreateConversationExecutorData = { stage: 'before', data: { key, generatorId, config } };
    const executionContext = new ExecutionContext<CreateConversationExecutorData>(data);
    executionContext.contexts.set(conversationConfigContext, toJS(config));

    await this.onCreateConversation.execute(data, executionContext);

    const conversation = await this.aiChatConversationsResource.createConversation(
      key,
      generatorId,
      executionContext.getContext(conversationConfigContext),
    );

    this.selectConversation(conversation.id);
    await this.onCreateConversation.execute({ stage: 'after', data: conversation }, executionContext);

    return conversation;
  }

  async newConversation(key: IConnectionInfoParams | null): Promise<AIChatConversationInfo | null> {
    const contexts = await this.onNewConversation.execute({ stage: 'before', data: key });

    if (ExecutorInterrupter.isInterrupted(contexts)) {
      return null;
    }

    const emptyConversation = await this.getEmptyConversation(this.currentConversationId);
    const conversation = emptyConversation ?? (await this.createConversation(key));

    await this.onNewConversation.execute({ stage: 'after', data: conversation });

    return conversation;
  }

  private async ensureConversation(): Promise<void> {
    const key = this.connectionKey;
    await this.aiChatConversationsResource.load(ChatConversationConnectionKey(key));

    if (this.aiChatService.isActive && key === this.connectionKey && !this.currentConversationId) {
      await this.createConversation(key ?? null);
    }
  }

  private resetConversation(): void {
    this.selectConversation(null);
  }

  private async getEmptyConversation(conversationId: string | null): Promise<AIChatConversationInfo | null> {
    if (!conversationId) {
      return null;
    }

    const messages = await this.aiChatMessagesResource.load(conversationId);

    if (messages.length > 0) {
      return null;
    }

    return await this.aiChatConversationsResource.load(conversationId);
  }
}
