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
import { type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { ExecutionContext, Executor, ExecutorInterrupter, type ISyncContextLoader } from '@cloudbeaver/core-executor';

import {
  AIChatConversationsResource,
  compareConversations,
  type AIChatConversationConfig,
  type AIChatConversationInfo,
} from './AIChatConversationsResource.js';
import { AIChatContextService } from '../AIChatContext/AIChatContextService.js';
import { EAIConversationPromptGeneratorId } from '../../EAIConversationPromptGeneratorId.js';
import { AIChatMessagesResource } from '../AIChatMessage/AIChatMessagesResource.js';
import { conversationConfigContext } from './conversationConfigContext.js';
import { AIChatService } from '../AIChatService.js';
import { ConversationPublicationError } from './conversationTransport.js';
import { ConversationReadSuperseded } from './conversationMetadata.js';

type NewConversationExecutorData = { stage: 'before'; data: IConnectionInfoParams | null } | { stage: 'after'; data: AIChatConversationInfo };

type CancelConversationExecutorData = { stage: 'before' | 'after'; data: { conversationId: string } };

type CreateConversationExecutorData =
  | { stage: 'before'; data: { key: IConnectionInfoParams | null; generatorId?: EAIConversationPromptGeneratorId; config: AIChatConversationConfig } }
  | { stage: 'after'; data: AIChatConversationInfo };

export const conversationIntentIsCurrent: ISyncContextLoader<() => boolean> = () => () => true;

interface ConversationSelectionIntent {
  readonly isCurrent: () => boolean;
  readonly select: (id: string) => void;
}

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
    const context = this.aiChatContextService.currentContext;
    const sorted = this.aiChatConversationsResource.getHistory(context?.connectionKey).sort(compareConversations);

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

  private conversationId: string | null;
  private selectionRevision = 0;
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

    this.aiChatContextService.onContextChange.addHandler(this.onContextChange);
    this.aiChatConversationsResource.onItemDelete.addHandler(this.onDelete);

    makeObservable<this, 'conversationId'>(this, {
      conversationId: observable.ref,
      currentConversationId: computed,
      defaultConversation: computed,
      processing: computed,
    });

    this.reactionDisposer = reaction(
      () => [this.aiChatService.isActive, this.aiChatContextService.currentContext, this.aiChatConversationsResource.metadata] as const,
      ([active, , owner], previous) => {
        if (previous && owner !== previous[2]) {
          this.resetConversation();
        }

        if (previous?.[0] && !active) {
          this.selectionRevision++;
        }

        if (active && owner) {
          this.ensureConversation().catch((exception: Error) => {
            if (!(exception instanceof ConversationReadSuperseded)) {
              this.notificationService.logException(exception, 'plugin_ai_chat_conversation_initialization_failed');
            }
          });
        }
      },
      { fireImmediately: true, equals: comparer.shallow },
    );
  }

  private readonly onContextChange = () => this.resetConversation();
  private readonly onDelete = (conversationId: string) => {
    if (this.conversationId === conversationId) {
      this.resetConversation();
    }
  };

  override dispose(): void {
    this.aiChatContextService.onContextChange.removeHandler(this.onContextChange);
    this.aiChatConversationsResource.onItemDelete.removeHandler(this.onDelete);
    this.selectionRevision++;
    this.reactionDisposer?.();
  }

  selectConversation(conversationId: string | null): void {
    this.selectionRevision++;

    if (this.conversationId !== conversationId) {
      this.conversationId = conversationId;
    }
  }

  async deleteConversation(conversationId: string): Promise<void> {
    await this.aiChatConversationsResource.deleteConversation(conversationId);
  }

  async cancelConversation(conversationId: string): Promise<void> {
    const isCurrent = this.aiChatConversationsResource.captureOwner();
    const contexts = await this.onCancelConversation.execute({ stage: 'before', data: { conversationId } });

    if (ExecutorInterrupter.isInterrupted(contexts) || !isCurrent()) {
      return;
    }

    const cancelled = await this.aiChatConversationsResource.cancelConversation(conversationId);

    if (cancelled && isCurrent()) {
      try {
        await this.onCancelConversation.execute({ stage: 'after', data: { conversationId } });
      } catch (cause) {
        throw new ConversationPublicationError(cancelled, cause);
      }
    }
  }

  async updateConversation(conversationId: string, config: AIChatConversationConfig): Promise<AIChatConversationInfo> {
    const conversation = await this.aiChatConversationsResource.updateConversation(conversationId, config);
    return conversation;
  }

  async createConversation(
    key: IConnectionInfoParams | null,
    generatorId?: EAIConversationPromptGeneratorId,
    config: AIChatConversationConfig = {},
    intent = this.captureSelectionIntent(),
  ): Promise<AIChatConversationInfo> {
    return await this.createCapturedConversation(intent, key, generatorId, config);
  }

  captureOwner(): () => boolean {
    return this.aiChatConversationsResource.captureOwner();
  }

  captureSelectionIntent(): ConversationSelectionIntent {
    const ownsSession = this.captureOwner();
    let revision = this.selectionRevision;
    const isCurrent = () => ownsSession() && revision === this.selectionRevision;

    return {
      isCurrent,
      select: id => {
        if (isCurrent()) {
          revision = ++this.selectionRevision;
          this.conversationId = id;
        }
      },
    };
  }

  private async createCapturedConversation(
    intent: ConversationSelectionIntent,
    key: IConnectionInfoParams | null,
    generatorId?: EAIConversationPromptGeneratorId,
    config: AIChatConversationConfig = {},
    canDispatch = intent.isCurrent,
  ): Promise<AIChatConversationInfo> {
    const data: CreateConversationExecutorData = { stage: 'before', data: { key, generatorId, config } };
    const executionContext = new ExecutionContext<CreateConversationExecutorData>(data);
    executionContext.contexts.set(conversationConfigContext, toJS(config));
    executionContext.contexts.set(conversationIntentIsCurrent, intent.isCurrent);

    await this.onCreateConversation.execute(data, executionContext);

    if (!canDispatch()) {
      throw new Error('The conversation creation is no longer current');
    }

    const conversation = await this.aiChatConversationsResource.createConversation(
      key,
      generatorId,
      executionContext.getContext(conversationConfigContext),
      canDispatch,
    );

    if (intent.isCurrent()) {
      try {
        intent.select(conversation.id);
        await this.onCreateConversation.execute({ stage: 'after', data: conversation }, executionContext);
      } catch (cause) {
        throw new ConversationPublicationError(conversation, cause);
      }
    }

    return conversation;
  }

  async newConversation(key: IConnectionInfoParams | null): Promise<AIChatConversationInfo | null> {
    const intent = this.captureSelectionIntent();
    const { isCurrent } = intent;
    const data: NewConversationExecutorData = { stage: 'before', data: key };
    const executionContext = new ExecutionContext<NewConversationExecutorData>(data);
    executionContext.contexts.set(conversationIntentIsCurrent, isCurrent);
    const contexts = await this.onNewConversation.execute(data, executionContext);

    if (ExecutorInterrupter.isInterrupted(contexts) || !isCurrent()) {
      return null;
    }

    const emptyConversation = await this.getEmptyConversation(this.currentConversationId, isCurrent);

    if (!isCurrent()) {
      return null;
    }

    const conversation = emptyConversation ?? (await this.createCapturedConversation(intent, key));

    if (isCurrent()) {
      const after: NewConversationExecutorData = { stage: 'after', data: conversation };
      const afterContext = new ExecutionContext<NewConversationExecutorData>(after);
      afterContext.contexts.set(conversationIntentIsCurrent, isCurrent);
      await this.onNewConversation.execute(after, afterContext);
    }

    return conversation;
  }

  private async ensureConversation(): Promise<void> {
    const context = this.aiChatContextService.currentContext;
    const intent = this.captureSelectionIntent();
    const isCurrent = () => intent.isCurrent() && this.aiChatService.isActive && this.aiChatContextService.currentContext === context;

    if (!isCurrent()) {
      return;
    }

    await this.aiChatConversationsResource.loadHistory(context?.connectionKey);

    if (isCurrent() && !this.currentConversationId && this.aiChatConversationsResource.canAutomaticallyCreate(context?.connectionKey)) {
      const canDispatch = () =>
        isCurrent() && !this.currentConversationId && this.aiChatConversationsResource.hasSuccessfulEmptyHistory(context?.connectionKey);

      await this.createCapturedConversation(intent, context?.connectionKey ?? null, undefined, undefined, canDispatch);
    }
  }

  private resetConversation(): void {
    this.selectConversation(null);
  }

  private async getEmptyConversation(conversationId: string | null, isCurrent: () => boolean): Promise<AIChatConversationInfo | null> {
    if (!conversationId) {
      return null;
    }

    try {
      await this.aiChatMessagesResource.load(conversationId, isCurrent);
    } catch (cause) {
      if (cause instanceof ConversationReadSuperseded) {
        return null;
      }

      throw cause;
    }

    if (!isCurrent() || !this.aiChatMessagesResource.hasSuccessfulEmptyHistory(conversationId)) {
      return null;
    }

    const conversation = await this.aiChatConversationsResource.load(conversationId);

    return isCurrent() && this.aiChatMessagesResource.hasSuccessfulEmptyHistory(conversationId) ? conversation : null;
  }
}
