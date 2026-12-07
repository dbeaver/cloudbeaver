/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { createAtom, observable, runInAction } from 'mobx';

import { ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';
import type { SessionEventSource } from '@cloudbeaver/core-root';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { getChatConversationMessages, sendConversationMessage } from '@cloudbeaver/core-sdk/effect';
import type { Effect } from 'effect';
import type { GraphQLProtocol } from 'effect/graphql';
import { Atom } from 'effect/reactivity';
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
  type WsaiChatMessageErrorEvent,
  type WsaiFunctionCallConfirmationEvent,
} from '@cloudbeaver/core-sdk';

import type { AIChatMessageEventHandler, IAiChatMessageChunkEvent, IAiChatMessageEvent } from './AIChatMessageEventHandler.js';
import type { AIChatConversationsResource } from '../AIChatConversation/AIChatConversationsResource.js';
import { ConversationReadSuperseded } from '../AIChatConversation/conversationMetadata.js';
import { captureConversationTransport, UnconfirmedConversationWrite } from '../AIChatConversation/conversationTransport.js';
import type { AIChatFunctionRegistryService } from '../../AIChatFunctionRegistryService.js';
import type { AIChatMessageRequestConfig } from './aiChatMessageRequestContext.js';
import { MessageHistory } from './messageHistory.js';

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

interface MessageHistoryLease {
  current: () => boolean;
  release: () => void;
  load: () => Promise<AiMessage[]>;
}

interface MessageHistoryEntry {
  history: MessageHistory;
  sendGrace: Set<ReturnType<typeof setTimeout>>;
}

type MessageHistoryStore = Map<object, MessageHistoryEntry>;

const BLOCKING_ROLES = [AiMessageType.Assistant, AiMessageType.Confirmation];
const SEND_INGRESS_GRACE_MS = 5000;

export class AIChatMessagesResource {
  readonly onMessageStream = new SyncExecutor<IMessageStreamData>();

  private readonly stores = new Set<MessageHistoryStore>();
  private readonly messageHistories = Atom.make(get => {
    const store: MessageHistoryStore = new Map();
    this.stores.add(store);
    get.addFinalizer(() => this.retireStore(store));

    return store;
  }).pipe(Atom.keepAlive);
  private readonly unsubscribe: Array<() => void> = [];
  private registered = false;
  private disposed = false;

  constructor(
    private readonly localizationService: LocalizationService,
    private readonly aiChatMessageEventHandler: AIChatMessageEventHandler,
    private readonly aiChatFunctionRegistryService: AIChatFunctionRegistryService,
    private readonly aiChatConversationsResource: AIChatConversationsResource,
    private readonly userInfoResource: UserInfoResource,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly sessionEventSource: SessionEventSource,
  ) {}

  register(): void {
    if (this.registered || this.disposed) {
      return;
    }

    this.registered = true;

    const addHandler = <T>(executor: ISyncExecutor<T>, handle: (data: T) => void) => {
      if (this.disposed) {
        return;
      }

      const callback = (data: T) => {
        if (!this.disposed) {
          handle(data);
        }
      };

      this.unsubscribe.push(() => executor.removeHandler(callback));
      executor.addHandler(callback);
    };

    const onEvent = <T>(id: CbServerEventId, callback: (data: T) => void) => {
      if (!this.disposed) {
        this.unsubscribe.push(this.aiChatMessageEventHandler.onEvent(id, callback));
      }
    };

    addHandler(this.sessionEventSource.onTransportContinuity, continuous => {
      if (!continuous) {
        for (const { history } of this.store?.values() ?? []) {
          history.reconcileListenerGap();
        }
      }
    });

    addHandler(this.userInfoResource.onUserChange, () => {
      const store = this.store;

      runInAction(() => {
        for (const entry of store?.values() ?? []) {
          this.clearHistory(entry);
        }

        store?.clear();
      });
    });

    addHandler(this.aiChatConversationsResource.onItemDelete, id => {
      const lifetime = this.aiChatConversationsResource.metadata?.exact.get(id);

      if (lifetime) {
        const store = this.store;
        const entry = store?.get(lifetime);

        if (entry) {
          this.clearHistory(entry);
          store?.delete(lifetime);
        }
      }
    });

    addHandler(this.aiChatConversationsResource.onDataOutdated, keys => {
      ResourceKeyUtils.forEach(keys, id => {
        if (typeof id === 'string') {
          this.history(id)?.invalidate();
        }
      });
    });

    onEvent<IAiChatMessageEvent>(CbServerEventId.CbAiChatMessage, data => {
      const owner = this.captureLifetime(data.conversationId);

      if (!owner) {
        return;
      }

      const { history, current } = owner;

      if (!history.getMessage(data.messageId)) {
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

        const row = runInAction(() => {
          const row = history.addLive(message, message.role === AiMessageType.Assistant);
          const shouldWait = BLOCKING_ROLES.includes(message.role) || message.functionResult?.type === AiFunctionType.Information;

          this.aiChatConversationsResource.publishActivity(data.conversationId, { waitingForResponse: shouldWait });

          return row;
        });

        if (current() && history.hasIngress && isFunctionConfirmationMessage(row) && !this.isExternalFunction(row)) {
          this.processFunctionCall(row, true, row);
        }
      }
    });

    onEvent<IAiChatMessageChunkEvent>(CbServerEventId.CbAiChatMessageChunk, data => {
      const owner = this.captureLifetime(data.conversationId);

      if (!owner) {
        return;
      }

      const { history, current } = owner;
      const param = createMessageParam(data.messageId, data.conversationId);
      const prevMessage = history.getMessage(param.id);
      const conversation = this.aiChatConversationsResource.get(data.conversationId);

      runInAction(() => {
        if (data.chunk && prevMessage) {
          if (conversation?.waitingForResponse && prevMessage.content === '') {
            this.onMessageStream.execute({ state: 'start', param });
          }

          if (current() && history.getMessage(param.id) === prevMessage) {
            prevMessage.content += data.chunk;

            if (!data.completed) {
              history.reviseLive(prevMessage, true);
            }
          }
        }

        if (current() && data.completed) {
          this.endStream(history, param);
        }
      });
    });

    onEvent<WsaiChatMessageErrorEvent>(CbServerEventId.CbAiChatMessageError, data => {
      const owner = this.captureLifetime(data.conversationId);

      if (!owner) {
        return;
      }

      const { history } = owner;
      const param = createMessageParam(data.messageId, data.conversationId);
      const prevMessage = history.getMessage(param.id);

      runInAction(() => {
        if (prevMessage) {
          prevMessage.role = AiMessageType.Error;
          prevMessage.content = data.errorMessage ?? this.localizationService.translate('plugin_ai_chat_generate_response_error');
        }

        this.endStream(history, param);
      });
    });
  }

  [Symbol.dispose](): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;

    try {
      for (const unsubscribe of this.unsubscribe.splice(0).reverse()) {
        unsubscribe();
      }
    } finally {
      for (const store of this.stores) {
        this.retireStore(store);
      }
    }
  }

  processFunctionCall(param: IMessageParam, confirmed: boolean, expected?: AiMessage): void {
    const owner = this.captureLifetime(param.conversationId);
    const message = owner?.history.getMessage(param.id);

    if (!owner || !message || (expected && message !== expected) || !isFunctionConfirmationMessage(message) || !message.functionConfirmation) {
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

    const current = () => owner.current() && owner.history.getMessage(param.id) === message;
    const onDeclineDispatched = () => {
      if (current()) {
        const conversation = this.aiChatConversationsResource.get(param.conversationId);

        if (conversation?.waitingForResponse) {
          runInAction(() => this.aiChatConversationsResource.publishActivity(param.conversationId, { waitingForResponse: false }));
        }
      }
    };

    const admitted = () => current() && (confirmed || this.aiChatConversationsResource.get(param.conversationId)?.waitingForResponse === true);

    this.aiChatMessageEventHandler.emitConfirmation(event, admitted, confirmed ? undefined : onDeclineDispatched);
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

  async sendMessage(
    conversationId: string,
    prompt: string,
    config: AIChatMessageRequestConfig = {},
    current: () => boolean = () => true,
  ): Promise<AiSendChatMessageInfoFragment> {
    const input = config.attachments;
    const attachments =
      input == null
        ? input
        : (Array.isArray(input) ? input : [input]).map(attachment => ({ ...attachment, image: attachment.image && { ...attachment.image } }));

    return await this.runSend(conversationId, current, async (request, admitted) => {
      const { message } = await request.write(api => api.sendConversationMessage({ conversationId, prompt, attachments }), admitted);
      return toCompatibleSend(conversationId, message);
    });
  }

  captureSendOwner(conversationId: string): { current: () => boolean; release: () => void } {
    const owner = this.captureLifetime(conversationId);
    const request = this.captureTransport(owner);
    let retained = true;

    return {
      current: () => retained && request.isCurrent(),
      release: () => {
        retained = false;
      },
    };
  }

  isSendBlocked(conversationId: string): boolean {
    return this.history(conversationId)?.sendBlocked === true;
  }

  hasSuccessfulEmptyHistory(conversationId: string): boolean {
    const history = this.history(conversationId);

    return !!history && history.snapshot.fresh && history.snapshot.members?.length === 0 && !history.sendBlocked && history.messages.length === 0;
  }

  async runMessageOperation<A, E>(
    conversationId: string,
    operation: Effect.Effect<A, E, GraphQLProtocol.GraphQLProtocol>,
    current: () => boolean,
  ): Promise<A> {
    return await this.runSend(conversationId, current, (request, admitted) => request.writeOperation(operation, admitted));
  }

  async processSendMessage<T>(conversationId: string, action: () => Promise<T>, admitted = () => true): Promise<T> {
    return await this.runSend(conversationId, admitted, action);
  }

  async deleteMessage(conversationId: string, messageId: string, expected?: AiMessage): Promise<void> {
    const owner = this.captureLifetime(conversationId);
    const request = this.captureTransport(owner);
    request.assertCurrent();
    const { history, lifetimeCurrent } = owner!;
    const message = expected ?? history.getMessage(messageId);
    const admitted = () => request.isCurrent() && !!message && history.getMessage(messageId) === message;

    await history.enqueue(async () => {
      if (!admitted()) {
        throw new Error('The message deletion is no longer current');
      }

      if (history.deletionNeedsReadback) {
        throw new Error('Refresh the message history before trying another deletion');
      }

      const messages = history.messages;
      const index = messages.findIndex(row => row === message);
      const suffix = index === -1 ? [] : messages.slice(index);
      const result = await request
        .write(api => api.deleteChatConversationMessage({ conversationId, messageId }), admitted)
        .catch(error => {
          if (error instanceof UnconfirmedConversationWrite && lifetimeCurrent()) {
            history.requireDeletionReadback();
          }

          throw error;
        });

      if (!result.aiClearLastChatMessages) {
        throw new Error('The server did not acknowledge message deletion');
      }

      request.publish(result, value => {
        history.requireDeletionReadback(suffix);
        return value;
      });
    });
  }

  history(conversationId: string): MessageHistory | undefined {
    return this.captureLifetime(conversationId)?.history;
  }

  get(conversationId: string): AiMessage[] | undefined {
    const history = this.history(conversationId);
    const messages = history?.messages;

    return history?.snapshot.members === undefined && messages?.length === 0 ? undefined : messages;
  }

  getMessage(param: IMessageParam): AiMessage | undefined {
    return this.history(param.conversationId)?.getMessage(param.id);
  }

  getMessageIndex(param: IMessageParam): number {
    return this.get(param.conversationId)?.findIndex(message => message.id === param.id) ?? -1;
  }

  clear(): void {
    runInAction(() => {
      for (const entry of this.store?.values() ?? []) {
        this.clearHistory(entry);
      }
    });
  }

  retainHistory(conversationId: string, expected?: MessageHistory, admitted = () => true): MessageHistoryLease | undefined {
    const owner = this.captureLifetime(conversationId);

    if (!owner || (expected && owner.history !== expected)) {
      return;
    }

    const { history } = owner;
    const lease = history.retain(() => owner.current() && admitted());

    return {
      current: lease.current,
      release: lease.release,
      load: () => {
        if (!lease.current()) {
          return Promise.reject(new ConversationReadSuperseded());
        }

        const request = this.captureTransport(owner);

        return history.load(owner.current, async current => {
          const { result } = await request.read(api => api.getChatConversationMessages({ conversationId }), current);

          if (
            result.messages.some(message => message.conversationId !== conversationId) ||
            new Set(result.messages.map(message => message.id)).size !== result.messages.length
          ) {
            throw new Error('The message history did not match the requested conversation');
          }

          return result.messages.map(toCompatibleMessage);
        });
      },
    };
  }

  retainStream(conversationId: string, expected: MessageHistory): (() => void) | undefined {
    const owner = this.captureLifetime(conversationId);
    return owner?.history === expected ? this.retainIngress(expected, owner.current) : undefined;
  }

  async load(conversationId: string, admitted?: () => boolean): Promise<AiMessage[]> {
    const lease = this.retainHistory(conversationId, undefined, admitted);

    if (!lease) {
      throw new ConversationReadSuperseded();
    }

    try {
      const messages = await lease.load();

      if (!lease.current()) {
        throw new ConversationReadSuperseded();
      }

      return messages;
    } finally {
      lease.release();
    }
  }

  private get store() {
    if (this.disposed) {
      return;
    }

    const session = this.effects.applicationIfInitialized?.current;

    return session?.active ? session.registry.get(this.messageHistories) : undefined;
  }

  private captureLifetime(conversationId: string) {
    if (this.disposed) {
      return;
    }

    const metadata = this.aiChatConversationsResource.metadata;
    const store = this.store;
    const lifetime = metadata?.row(conversationId);

    if (!metadata || !store || !lifetime || lifetime.deleted) {
      return;
    }

    let entry = store.get(lifetime);

    if (!entry) {
      const observation = createAtom('AI message history');
      const history = new MessageHistory(
        () => observation.reportObserved(),
        apply =>
          runInAction(() => {
            const value = apply();
            observation.reportChanged();

            return value;
          }),
        row => observable(row),
      );

      entry = { history, sendGrace: new Set() };
      store.set(lifetime, entry);
    }

    const { history, sendGrace } = entry;
    const epoch = history.epoch;
    const lifetimeCurrent = () =>
      this.store === store &&
      this.aiChatConversationsResource.metadata === metadata &&
      metadata.exact.get(conversationId) === lifetime &&
      !lifetime.deleted &&
      store.get(lifetime) === entry;

    return { history, sendGrace, lifetimeCurrent, current: () => lifetimeCurrent() && history.epoch === epoch };
  }

  private captureTransport(owner: ReturnType<AIChatMessagesResource['captureLifetime']>) {
    return captureConversationTransport(this.effects.applicationIfInitialized?.current, () => owner?.current() === true);
  }

  private clearHistory(entry: MessageHistoryEntry): void {
    this.cancelSendGrace(entry);
    entry.history.clear();
  }

  private retireStore(store: MessageHistoryStore): void {
    if (this.stores.delete(store)) {
      for (const entry of store.values()) {
        this.cancelSendGrace(entry);
        entry.history.releaseIngress();
      }

      store.clear();
    }
  }

  private cancelSendGrace({ sendGrace }: MessageHistoryEntry): void {
    for (const timer of sendGrace) {
      clearTimeout(timer);
    }

    sendGrace.clear();
  }

  private retainIngress(history: MessageHistory, current: () => boolean): () => void {
    const release = history.retainIngress(() => this.aiChatMessageEventHandler.acquireDemand());

    if (!current()) {
      release();
    }

    return release;
  }

  private async runSend<T>(
    conversationId: string,
    admitted: () => boolean,
    action: (request: ReturnType<typeof captureConversationTransport>, current: () => boolean) => Promise<T>,
  ): Promise<T> {
    const owner = this.captureLifetime(conversationId);
    const request = this.captureTransport(owner);
    request.assertCurrent();
    const { history, sendGrace, lifetimeCurrent } = owner!;
    const current = () => request.isCurrent() && admitted();

    if (!current()) {
      throw new Error('The message send is no longer current');
    }

    const releaseIngress = this.retainIngress(history, owner!.current);
    let retainAfterSend = false;

    try {
      return await history.enqueue(async () => {
        if (!current()) {
          throw new Error('The message send is no longer current');
        }

        if (history.sendBlocked) {
          throw new Error(this.localizationService.translate('plugin_ai_chat_unconfirmed_send'));
        }

        try {
          const result = await action(request, current);
          retainAfterSend = true;

          return result;
        } catch (error) {
          if (error instanceof UnconfirmedConversationWrite && lifetimeCurrent()) {
            history.blockSend();
            retainAfterSend = true;
          }

          throw error;
        }
      });
    } finally {
      if (retainAfterSend && owner!.current()) {
        const timer = setTimeout(() => {
          if (sendGrace.delete(timer)) {
            releaseIngress();
          }
        }, SEND_INGRESS_GRACE_MS);

        sendGrace.add(timer);
      } else {
        releaseIngress();
      }
    }
  }

  private endStream(history: MessageHistory, param: IMessageParam): void {
    const { conversationId, id } = param;
    const message = history.getMessage(id);
    const conversation = this.aiChatConversationsResource.get(conversationId);

    if (conversation?.waitingForResponse) {
      this.aiChatConversationsResource.publishActivity(conversationId, { waitingForResponse: false });
    }

    if (message) {
      history.reviseLive(message, false);
    } else {
      history.invalidate();
    }

    this.onMessageStream.execute({ state: 'end', param });
  }
}

export function toCompatibleSend(conversationId: string, message: sendConversationMessage.Result['message']): AiSendChatMessageInfoFragment {
  if (
    message.conversation.id !== conversationId ||
    message.userMessage.conversationId !== conversationId ||
    message.assistantMessage.conversationId !== conversationId
  ) {
    throw new UnconfirmedConversationWrite(new Error('The message response did not match the active conversation'));
  }

  const { conversation, userMessage, assistantMessage } = message;

  return {
    conversation: {
      ...conversation,
      dataSourceId: conversation.dataSourceId ?? undefined,
      promptGeneratorId: conversation.promptGeneratorId ?? undefined,
    },
    userMessage: toCompatibleMessage(userMessage),
    assistantMessage: toCompatibleMessage(assistantMessage),
  };
}

function toCompatibleMessage(message: getChatConversationMessages.Result['result']['messages'][number]): AiMessage {
  return {
    ...message,
    role: message.role as AiMessageType,
    attachments: message.attachments.map(attachment => ({ image: attachment.image ?? undefined })),
    functionCall: message.functionCall ? toFunctionCall(message.functionCall) : undefined,
    functionResult: message.functionResult ? { ...message.functionResult, type: message.functionResult.type as AiFunctionType } : undefined,
    functionConfirmation: message.functionConfirmation
      ? { functionCalls: message.functionConfirmation.functionCalls.map(toFunctionCall) }
      : undefined,
  };
}

function toFunctionCall(call: NonNullable<getChatConversationMessages.Result['result']['messages'][number]['functionCall']>): AiFunctionCall {
  return { ...call, hint: call.hint ?? undefined };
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
