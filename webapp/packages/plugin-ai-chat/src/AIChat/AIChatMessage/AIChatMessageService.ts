/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { injectable } from '@cloudbeaver/core-di';
import { ConfirmationDialog } from '@cloudbeaver/core-blocks';
import { DialogueStateResult, CommonDialogService } from '@cloudbeaver/core-dialogs';
import { LocalizationService } from '@cloudbeaver/core-localization';
import {
  ExecutionContext,
  Executor,
  ExecutorInterrupter,
  type IExecutionContext,
  type IExecutionContextProvider,
  type ISyncContextLoader,
} from '@cloudbeaver/core-executor';
import { ConnectionsManagerService, isConnectionInfoParamEqual, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import type { AiMessage, AiSendChatMessageInfoFragment } from '@cloudbeaver/core-sdk';

import { AIChatMessagesResource, isFunctionConfirmationMessage, isFunctionMessage, type IMessageParam } from './AIChatMessagesResource.js';
import { AIChatConversationsResource } from '../AIChatConversation/AIChatConversationsResource.js';
import { ConversationPublicationError } from '../AIChatConversation/conversationTransport.js';
import { aiChatMessageRequestContext } from './aiChatMessageRequestContext.js';

type IAiSendChatMessageInfo = AiSendChatMessageInfoFragment;

export enum EAiFunctionStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  REJECTED = 'REJECTED',
}

interface IAiSendChatMessageBeforeInfo {
  conversationId: string;
  connectionKey?: IConnectionInfoParams;
}

interface IMessageSendExecutorBeforeData {
  stage: 'before';
  data: IAiSendChatMessageBeforeInfo;
}

interface IMessageSendExecutorAfterData {
  stage: 'after';
  data: IAiSendChatMessageInfo;
}

export type MessageSendExecutorData = IMessageSendExecutorBeforeData | IMessageSendExecutorAfterData;
export const messageSendIsCurrent: ISyncContextLoader<() => boolean, MessageSendExecutorData> = () => () => true;

@injectable(() => [AIChatMessagesResource, AIChatConversationsResource, CommonDialogService, LocalizationService, ConnectionsManagerService])
export class AIChatMessageService {
  onMessageSend: Executor<MessageSendExecutorData>;
  private readonly pending = new Map<string, () => boolean>();

  constructor(
    private readonly aiChatMessagesResource: AIChatMessagesResource,
    private readonly aiChatConversationsResource: AIChatConversationsResource,
    private readonly commonDialogService: CommonDialogService,
    private readonly localizationService: LocalizationService,
    private readonly connectionsManagerService: ConnectionsManagerService,
  ) {
    this.onMessageSend = new Executor();

    this.onMessageSend.addHandler(this.updateConversation.bind(this));
  }

  async sendMessage<TContextData>(
    conversationId: string,
    prompt: string,
    context?: IExecutionContext<TContextData>,
    intentIsCurrent?: () => boolean,
  ): Promise<IAiSendChatMessageInfo | undefined> {
    return await this.processSendMessageAction(
      conversationId,
      (contexts, current) =>
        this.aiChatMessagesResource.sendMessage(conversationId, prompt, contexts.getContext(aiChatMessageRequestContext), current),
      context,
      intentIsCurrent,
    );
  }

  async deleteMessage(conversationId: string, messageId: string, expected?: AiMessage): Promise<void> {
    await this.aiChatMessagesResource.deleteMessage(conversationId, messageId, expected);
  }

  isSendBlocked(conversationId: string): boolean {
    return this.aiChatMessagesResource.isSendBlocked(conversationId);
  }

  /** @TODO change to the api status */
  getFunctionStatus(param: IMessageParam): EAiFunctionStatus | null {
    const index = this.aiChatMessagesResource.getMessageIndex(param);
    const messages = this.aiChatMessagesResource.get(param.conversationId);
    const message = messages?.[index];
    const conversation = this.aiChatConversationsResource.get(param.conversationId);

    if (!message || !isFunctionConfirmationMessage(message)) {
      return null;
    }

    const nextMessage = messages?.[index + 1];

    if (!nextMessage && conversation?.waitingForResponse) {
      return EAiFunctionStatus.PENDING;
    }

    if (nextMessage && isFunctionMessage(nextMessage)) {
      return EAiFunctionStatus.CONFIRMED;
    }

    return EAiFunctionStatus.REJECTED;
  }

  isFunctionConfirmationRequired(param: IMessageParam): boolean {
    const status = this.getFunctionStatus(param);
    return this.aiChatMessagesResource.isExternalFunction(param) && status === EAiFunctionStatus.PENDING;
  }

  async processSendMessageAction<TContextData>(
    conversationId: string,
    action: (contexts: IExecutionContextProvider<MessageSendExecutorData>, current: () => boolean) => Promise<IAiSendChatMessageInfo>,
    context?: IExecutionContext<TContextData>,
    intentIsCurrent = () => true,
  ): Promise<IAiSendChatMessageInfo | undefined> {
    const owner = this.aiChatMessagesResource.captureSendOwner(conversationId);

    try {
      if (!owner.current() || !intentIsCurrent() || this.isSendBlocked(conversationId) || this.pending.get(conversationId)?.()) {
        return;
      }

      this.pending.set(conversationId, owner.current);
      const initialConversation = await this.aiChatConversationsResource.load(conversationId);
      const key = initialConversation.dataSourceId;
      const current = () => {
        const live = this.aiChatConversationsResource.get(conversationId);
        return owner.current() && !!live && (key ? !!live.dataSourceId && isConnectionInfoParamEqual(key, live.dataSourceId) : !live.dataSourceId);
      };

      const preparing = () => current() && intentIsCurrent();

      if (!preparing()) {
        return;
      }

      const data: MessageSendExecutorData = { stage: 'before', data: { conversationId, connectionKey: key } };
      const executionContext = new ExecutionContext<MessageSendExecutorData>(data, context);
      executionContext.contexts.set(messageSendIsCurrent, preparing);
      const contexts = await this.onMessageSend.execute(data, executionContext);

      if (!preparing() || ExecutorInterrupter.isInterrupted(contexts)) {
        return;
      }

      if (key) {
        const connection = await this.connectionsManagerService.requireConnection(key);
        const conversation = this.aiChatConversationsResource.get(conversationId);

        if (!connection || !preparing() || !conversation || !this.aiChatConversationsResource.isCurrentRow(conversation)) {
          return;
        }

        if (conversation.settings?.metaTransferConfirmed === false) {
          const { status } = await this.commonDialogService.open(ConfirmationDialog, {
            title: 'plugin_ai_chat_metadata_transfer_confirmation_title',
            message: 'plugin_ai_chat_metadata_transfer_confirmation_message',
            confirmActionText: 'plugin_ai_chat_metadata_transfer_confirmation',
            size: 'medium',
          });

          const consentCurrent = () => preparing() && this.aiChatConversationsResource.isCurrentRow(conversation);

          if (status === DialogueStateResult.Rejected || !consentCurrent()) {
            return;
          }

          const updated = await this.aiChatConversationsResource.updateConversation(
            conversation.id,
            { settings: { metaTransferConfirmed: true } },
            consentCurrent,
          );

          if (!owner.current() || !updated.dataSourceId || !isConnectionInfoParamEqual(key, updated.dataSourceId)) {
            return;
          }

          if (updated.settings?.metaTransferConfirmed === false) {
            throw new Error(this.localizationService.translate('plugin_ai_chat_metadata_transfer_rejection'));
          }

          if (this.aiChatConversationsResource.get(conversationId) !== updated) {
            return;
          }
        }
      }

      const canDispatch = () => {
        const live = this.aiChatConversationsResource.get(conversationId);
        return (
          preparing() && !!live && this.aiChatConversationsResource.isCurrentRow(live) && (!key || live.settings?.metaTransferConfirmed !== false)
        );
      };

      if (!canDispatch()) {
        return;
      }

      const message = await action(contexts, canDispatch);

      if (current() && message.conversation.id === conversationId) {
        try {
          executionContext.contexts.set(messageSendIsCurrent, current);
          await this.onMessageSend.execute({ stage: 'after', data: message }, executionContext);
        } catch (cause) {
          throw new ConversationPublicationError(message, cause);
        }
      }

      return message;
    } finally {
      if (this.pending.get(conversationId) === owner.current) {
        this.pending.delete(conversationId);
      }

      owner.release();
    }
  }

  private updateConversation({ stage, data }: MessageSendExecutorData, contexts: IExecutionContextProvider<MessageSendExecutorData>): void {
    if (stage === 'after' && contexts.getContext(messageSendIsCurrent)()) {
      const { id, caption, time, waitingForResponse } = data.conversation;
      this.aiChatConversationsResource.publishActivity(id, { caption, time, waitingForResponse });
    }
  }
}
