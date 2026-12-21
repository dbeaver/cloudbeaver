/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ClipboardEvent, DragEvent, RefObject } from 'react';
import { makeObservable, observable, runInAction } from 'mobx';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { PlaceholderContainer } from '@cloudbeaver/core-blocks';
import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { ExecutionContext, ExecutorInterrupter, SyncExecutor } from '@cloudbeaver/core-executor';
import type { AiSendChatMessageInfoFragment } from '@cloudbeaver/core-sdk';
import { isNotNullDefined } from '@dbeaver/js-helpers';

import { AIChatConversationsService, conversationIntentIsCurrent } from '../AIChatConversation/AIChatConversationsService.js';
import { AIChatMessageService } from '../AIChatMessage/AIChatMessageService.js';
import { AIChatConversationsResource } from '../AIChatConversation/AIChatConversationsResource.js';
import { ConversationPublicationError } from '../AIChatConversation/conversationTransport.js';
import { AIChatInputState } from './AIChatInputState.js';

export interface IAIChatInputContext {
  readonly conversationId: string | null;
  readonly connectionKey?: IConnectionInfoParams;
  readonly textareaRef: RefObject<HTMLTextAreaElement | null>;
}

export interface IAIChatInputProps {
  input: IAIChatInputContext;
}

export interface IAIChatInputDragEvent extends IAIChatInputProps {
  event: DragEvent<HTMLElement>;
}

export interface IAIChatInputPasteEvent extends IAIChatInputProps {
  event: ClipboardEvent<HTMLTextAreaElement>;
}

export interface IAIChatInputValidation extends IAIChatInputProps {
  prompt: string;
  hasContent: boolean;
  valid: boolean;
}

export interface IAIChatInputSubmission extends IAIChatInputProps {
  prompt: string;
}

@injectable(() => [AIChatConversationsService, AIChatMessageService, UserInfoResource, AIChatConversationsResource])
export class AIChatInputService {
  readonly onDrag = new SyncExecutor<IAIChatInputDragEvent>();
  readonly onPaste = new SyncExecutor<IAIChatInputPasteEvent>();
  readonly onValidate = new SyncExecutor<IAIChatInputValidation>();
  readonly onPrepareSubmit = new SyncExecutor<IAIChatInputSubmission>();

  readonly beforeInput = new PlaceholderContainer<IAIChatInputProps>();
  readonly dragPreview = new PlaceholderContainer<IAIChatInputProps>();

  private readonly states = new Map<string, AIChatInputState>();
  private readonly releaseHandlers: () => void;

  constructor(
    private readonly aiChatConversationsService: AIChatConversationsService,
    private readonly aiChatMessageService: AIChatMessageService,
    userInfoResource: UserInfoResource,
    private readonly aiChatConversationsResource: AIChatConversationsResource,
  ) {
    makeObservable<this, 'states'>(this, {
      states: observable.shallow,
    });

    const reset = () => this.resetSession();
    const onDelete = (conversationId: string) => {
      runInAction(() => {
        for (const [key, state] of this.states) {
          if (state.conversationId === conversationId) {
            this.states.delete(key);
          }
        }
      });
    };

    const created = this.aiChatConversationsService.onCreateConversation;
    const onCreate: Parameters<typeof created.addHandler>[0] = ({ stage, data }, contexts) => {
      if (stage !== 'after' || !contexts.getContext(conversationIntentIsCurrent)()) {
        return;
      }

      const input = { conversationId: null, connectionKey: data.dataSourceId ?? undefined };
      const key = this.getStateKey(input);
      const state = this.states.get(key);

      if (!state || state.conversationId !== null) {
        return;
      }

      runInAction(() => {
        state.conversationId = data.id;
        this.states.set(this.getStateKey(input, data.id), state);
        this.states.delete(key);
      });
    };

    userInfoResource.onUserChange.addHandler(reset);
    aiChatConversationsResource.onItemDelete.addHandler(onDelete);
    created.addHandler(onCreate);
    this.releaseHandlers = () => {
      userInfoResource.onUserChange.removeHandler(reset);
      aiChatConversationsResource.onItemDelete.removeHandler(onDelete);
      created.removeHandler(onCreate);
    };
  }

  resetSession(): void {
    runInAction(() => this.states.clear());
  }

  dispose(): void {
    this.releaseHandlers();
    this.resetSession();
  }

  getState(input: IAIChatInputContext): AIChatInputState {
    const key = this.getStateKey(input);
    let state = this.states.get(key);

    if (!state) {
      state = new AIChatInputState(input.conversationId);
      this.states.set(key, state);
    }

    return state;
  }

  canSubmit(input: IAIChatInputContext, prompt: string): boolean {
    const data: IAIChatInputValidation = { input, prompt, hasContent: prompt.trim().length > 0, valid: true };
    this.onValidate.execute(data);

    return data.hasContent && data.valid && (input.conversationId === null || !this.aiChatMessageService.isSendBlocked(input.conversationId));
  }

  async submit(input: IAIChatInputContext, prompt: string): Promise<AiSendChatMessageInfoFragment | undefined> {
    const current = this.aiChatConversationsResource.captureOwner();
    const intent = input.conversationId === null ? this.aiChatConversationsService.captureSelectionIntent() : undefined;

    if (!this.canSubmit(input, prompt) || this.aiChatConversationsService.processing) {
      return;
    }

    const data: IAIChatInputSubmission = { input, prompt: prompt.trim() };
    const context = new ExecutionContext(data);
    this.onPrepareSubmit.execute(data, context);

    if (ExecutorInterrupter.isInterrupted(context) || !current() || (intent && !intent.isCurrent())) {
      return;
    }

    let conversationId = input.conversationId;

    if (!isNotNullDefined(conversationId)) {
      const conversation = await this.aiChatConversationsService.createConversation(input.connectionKey ?? null, undefined, undefined, intent);
      conversationId = conversation.id;
    }

    if (!current() || (intent && !intent.isCurrent())) {
      return;
    }

    const draft = this.states.get(this.getStateKey(input, conversationId));
    const originalPrompt = draft?.prompt;

    try {
      const message = await this.aiChatMessageService.sendMessage(conversationId, data.prompt, context, intent?.isCurrent);

      return current() ? message : undefined;
    } catch (error) {
      if (
        error instanceof ConversationPublicationError &&
        current() &&
        draft &&
        draft.prompt === originalPrompt &&
        this.states.get(this.getStateKey(input, conversationId)) === draft
      ) {
        draft.setPrompt('');
      }

      throw error;
    }
  }

  private getStateKey(input: Pick<IAIChatInputContext, 'conversationId' | 'connectionKey'>, conversationId = input.conversationId): string {
    return JSON.stringify([conversationId, input.connectionKey?.projectId, input.connectionKey?.connectionId]);
  }
}
