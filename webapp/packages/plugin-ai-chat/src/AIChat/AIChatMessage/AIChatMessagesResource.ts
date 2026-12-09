/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { runInAction } from 'mobx';

import { CachedMapResource, isResourceAlias, type ResourceKey, resourceKeyList, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import {
  type AiFunctionCall,
  type AiFunctionConfirmation,
  type AiFunctionResult,
  AiFunctionType,
  type AiMessage,
  type AiSendChatMessageInfoFragment,
  AiMessageType,
  CbClientEventId,
  CbServerEventId,
  GraphQLService,
  type WsaiChatMessageErrorEvent,
  type WsaiFunctionCallConfirmationEvent,
} from '@cloudbeaver/core-sdk';

import { AIChatMessageEventHandler, type IAiChatMessageChunkEvent, type IAiChatMessageEvent } from './AIChatMessageEventHandler.js';
import { AIChatConversationsResource } from '../AIChatConversation/AIChatConversationsResource.js';
import { AIChatFunctionRegistryService } from '../../AIChatFunctionRegistryService.js';
import type { AIChatMessageRequestConfig } from './aiChatMessageRequestContext.js';

export interface IAIFunctionMessage extends AiMessage {
  role: AiMessageType.Function;
  functionCall: AiFunctionCall;
  functionResult: AiFunctionResult;
}

export interface IAIFunctionConfirmationMessage extends AiMessage {
  role: AiMessageType.Confirmation;
  functionConfirmation?: AiFunctionConfirmation;
}

type AIMessage = AiMessage | IAIFunctionMessage | IAIFunctionConfirmationMessage;

export interface IMessageParam {
  id: string;
  conversationId: string;
}

interface IMessageStreamData {
  param: IMessageParam;
  state: 'start' | 'end';
}

const BLOCKING_ROLES = [AiMessageType.Assistant, AiMessageType.Confirmation];

export class AIChatMessagesResource extends CachedMapResource<string, AiMessage[]> {
  onMessageStream: SyncExecutor<IMessageStreamData>;
  readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly localizationService: LocalizationService,
    private readonly aiChatMessageEventHandler: AIChatMessageEventHandler,
    private readonly aiChatFunctionRegistryService: AIChatFunctionRegistryService,
    private readonly aiChatConversationsResource: AIChatConversationsResource,
    userInfoResource: UserInfoResource,
  ) {
    super();

    this.onMessageStream = new SyncExecutor();

    const onUserChanged = () => this.clear();
    const onConversationDeleted = this.delete.bind(this);
    const onConversationOutdated = this.markOutdated.bind(this);
    userInfoResource.onUserChange.addHandler(onUserChanged);

    aiChatConversationsResource.onItemDelete.addHandler(onConversationDeleted);
    aiChatConversationsResource.onDataOutdated.addHandler(onConversationOutdated);

    const unsubscribeMessage = aiChatMessageEventHandler.onEvent<IAiChatMessageEvent>(
      CbServerEventId.CbAiChatMessage,
      data => {
        const param = createMessageParam(data.messageId, data.conversationId);
        const hasMessage = !!this.getMessage(param);
        const conversation = aiChatConversationsResource.get(data.conversationId);

        if (!hasMessage) {
          const message: AiMessage = {
            id: data.messageId,
            conversationId: data.conversationId,
            displayMessage: data.displayMessage,
            role: data.role as AiMessageType,
            content: data.content,
            time: data.time,
            attachments: data.attachments ?? [],
            functionCall: data.functionCall,
            functionResult: data.functionResult,
            functionConfirmation: data.functionConfirmation,
          };

          runInAction(() => {
            this.addMessages(data.conversationId, [message]);

            const shouldWait = BLOCKING_ROLES.includes(message.role) || message.functionResult?.type === AiFunctionType.Information;

            if (conversation) {
              conversation.waitingForResponse = shouldWait;
            }
          });

          if (isFunctionConfirmationMessage(message) && !this.isExternalFunction(param)) {
            this.processFunctionCall(param, true);
          }
        }
      },
      undefined,
      this,
    );

    const unsubscribeChunk = aiChatMessageEventHandler.onEvent<IAiChatMessageChunkEvent>(
      CbServerEventId.CbAiChatMessageChunk,
      data => {
        const param = createMessageParam(data.messageId, data.conversationId);
        const prevMessage = this.getMessage(param);
        const conversation = aiChatConversationsResource.get(data.conversationId);

        runInAction(() => {
          if (data.chunk && prevMessage) {
            if (conversation?.waitingForResponse && prevMessage.content === '') {
              this.onMessageStream.execute({ state: 'start', param });
            }

            prevMessage.content += data.chunk;
          }

          if (data.completed) {
            this.onMessageStream.execute({ state: 'end', param });
          }
        });
      },
      undefined,
      this,
    );

    const unsubscribeError = aiChatMessageEventHandler.onEvent<WsaiChatMessageErrorEvent>(
      CbServerEventId.CbAiChatMessageError,
      data => {
        const param = createMessageParam(data.messageId, data.conversationId);
        const prevMessage = this.getMessage(param);

        runInAction(() => {
          if (prevMessage) {
            prevMessage.role = AiMessageType.Error;
            prevMessage.content = data.errorMessage ?? this.localizationService.translate('plugin_ai_chat_generate_response_error');
          }

          this.onMessageStream.execute({ state: 'end', param });
        });
      },
      undefined,
      this,
    );

    const finishMessage: Parameters<AIChatMessagesResource['onMessageStream']['addHandler']>[0] = data => {
      if (data.state === 'end') {
        const message = this.getMessage(data.param);
        const conversation = aiChatConversationsResource.get(data.param.conversationId);

        if (conversation?.waitingForResponse) {
          conversation.waitingForResponse = false;
        }

        if (!message) {
          this.markOutdated(data.param.conversationId);
        }
      }
    };
    this.onMessageStream.addHandler(finishMessage);
    this.releaseListeners = () => {
      this.onMessageStream.removeHandler(finishMessage);
      unsubscribeError();
      unsubscribeChunk();
      unsubscribeMessage();
      aiChatConversationsResource.onDataOutdated.removeHandler(onConversationOutdated);
      aiChatConversationsResource.onItemDelete.removeHandler(onConversationDeleted);
      userInfoResource.onUserChange.removeHandler(onUserChanged);
    };
  }

  processFunctionCall(param: IMessageParam, confirmed: boolean): void {
    const message = this.getMessage(param);

    if (!message || !isFunctionConfirmationMessage(message) || !message.functionConfirmation) {
      return;
    }

    const event: WsaiFunctionCallConfirmationEvent = {
      id: CbClientEventId.CbClientAiFunctionCallConfirmation,
      conversationId: param.conversationId,
      messageId: param.id,
    };

    const callIds = message.functionConfirmation.functionCalls.map(c => c.id);

    if (confirmed) {
      event.confirmedFunctionCalls = callIds;
    } else {
      event.declinedFunctionCalls = callIds;
    }

    this.aiChatMessageEventHandler.emit<WsaiFunctionCallConfirmationEvent>(event);

    runInAction(() => {
      if (!confirmed) {
        const conversation = this.aiChatConversationsResource.get(param.conversationId);

        if (conversation?.waitingForResponse) {
          conversation.waitingForResponse = false;
        }
      }
    });
  }

  isExternalFunction(param: IMessageParam): boolean {
    const message = this.getMessage(param);

    if (!message || !isFunctionConfirmationMessage(message) || !message.functionConfirmation) {
      return false;
    }

    return message.functionConfirmation.functionCalls.some(call => {
      const func = this.aiChatFunctionRegistryService.getFunction(call.functionName);
      return func?.system === false;
    });
  }

  async sendMessage(conversationId: string, prompt: string, config: AIChatMessageRequestConfig = {}): Promise<AiSendChatMessageInfoFragment> {
    return await this.processSendMessage(conversationId, async () => {
      const { message } = await this.graphQLService.sdk.sendConversationMessage({ ...config, conversationId, prompt });
      return message;
    });
  }

  async processSendMessage<T>(conversationId: string, action: () => Promise<T>): Promise<T> {
    const useId = this.trackUse(conversationId);
    const message = await this.performUpdate(conversationId, undefined, action);

    if (useId) {
      setTimeout(() => this.freeUse(conversationId, useId), 5000);
    }

    return message;
  }

  async deleteMessage(conversationId: string, messageId: string): Promise<void> {
    await this.performUpdate(conversationId, undefined, async () => {
      await this.graphQLService.sdk.deleteChatConversationMessage({ conversationId, messageId });
    });

    this.markOutdated(conversationId);
  }

  getMessage(param: IMessageParam): AiMessage | undefined {
    const messages = this.data.get(param.conversationId) ?? [];
    const message = messages?.find(m => m.id === param.id);

    return message;
  }

  getMessageIndex(param: IMessageParam): number {
    const messages = this.data.get(param.conversationId) ?? [];
    const messageIndex = messages?.findIndex(m => m.id === param.id);

    return messageIndex;
  }

  protected async loader(key: ResourceKey<string>): Promise<Map<string, AiMessage[]>> {
    if (isResourceAlias(key)) {
      throw new Error('Aliases are not supported in this resource');
    }

    const messageList = new Map<string, AiMessage[]>();

    await ResourceKeyUtils.forEachAsync(key, async conversationId => {
      const { result } = await this.graphQLService.sdk.getChatConversationMessages({ conversationId });

      messageList.set(conversationId, result.messages);
    });

    this.set(resourceKeyList(Array.from(messageList.keys())), Array.from(messageList.values()));

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }

  private addMessages(conversationId: string, messages: AIMessage[]) {
    const prevMessages = this.data.get(conversationId) ?? [];
    const newMessages = [];

    for (const message of messages) {
      if (!prevMessages.some(m => m.id === message.id)) {
        newMessages.push(message);
      }
    }

    this.set(conversationId, [...prevMessages, ...newMessages]);
  }

  private trackUse(conversationId: string) {
    if (this.useTracker.isInUse(conversationId)) {
      return;
    }

    return this.useTracker.use(conversationId);
  }

  private freeUse(conversationId: string, useId: string) {
    if (this.useTracker.isInUse(conversationId)) {
      this.useTracker.free(conversationId, useId);
    }
  }
}

export function createMessageParam(id: string, conversationId: string): IMessageParam {
  return { id, conversationId };
}

export function isFunctionMessage(message: AIMessage): message is IAIFunctionMessage {
  return message.role === AiMessageType.Function;
}

export function isFunctionConfirmationMessage(message: AIMessage): message is IAIFunctionConfirmationMessage {
  return message.role === AiMessageType.Confirmation;
}
