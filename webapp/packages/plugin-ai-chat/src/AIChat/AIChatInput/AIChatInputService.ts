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
import { ExecutionContext, ExecutorInterrupter, SyncExecutor } from '@cloudbeaver/core-executor';
import type { AiSendChatMessageInfoFragment } from '@cloudbeaver/core-sdk';
import { isNotNullDefined } from '@dbeaver/js-helpers';

import { AIChatConversationsService } from '../AIChatConversation/AIChatConversationsService.js';
import { AIChatMessageService } from '../AIChatMessage/AIChatMessageService.js';
import { AIChatConversationsResource } from '../AIChatConversation/AIChatConversationsResource.js';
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

export class AIChatInputService {
  readonly releaseListeners: () => void;
  readonly onDrag = new SyncExecutor<IAIChatInputDragEvent>();
  readonly onPaste = new SyncExecutor<IAIChatInputPasteEvent>();
  readonly onValidate = new SyncExecutor<IAIChatInputValidation>();
  readonly onPrepareSubmit = new SyncExecutor<IAIChatInputSubmission>();

  readonly beforeInput = new PlaceholderContainer<IAIChatInputProps>();
  readonly dragPreview = new PlaceholderContainer<IAIChatInputProps>();

  private readonly states = new Map<string, AIChatInputState>();

  constructor(
    private readonly aiChatConversationsService: AIChatConversationsService,
    private readonly aiChatMessageService: AIChatMessageService,
    userInfoResource: UserInfoResource,
    aiChatConversationsResource: AIChatConversationsResource,
  ) {
    makeObservable<this, 'states'>(this, {
      states: observable.shallow,
    });

    const onUserChanged = () => {
      this.states.clear();
    };

    const onConversationDeleted: Parameters<AIChatConversationsResource['onItemDelete']['addHandler']>[0] = conversationId => {
      runInAction(() => {
        for (const [key, state] of this.states) {
          if (state.conversationId === conversationId) {
            this.states.delete(key);
          }
        }
      });
    };

    const onConversationCreated: Parameters<AIChatConversationsService['onCreateConversation']['addHandler']>[0] = ({ stage, data }) => {
      if (stage !== 'after') {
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
    userInfoResource.onUserChange.addHandler(onUserChanged);
    aiChatConversationsResource.onItemDelete.addHandler(onConversationDeleted);
    this.aiChatConversationsService.onCreateConversation.addHandler(onConversationCreated);
    this.releaseListeners = () => {
      this.aiChatConversationsService.onCreateConversation.removeHandler(onConversationCreated);
      aiChatConversationsResource.onItemDelete.removeHandler(onConversationDeleted);
      userInfoResource.onUserChange.removeHandler(onUserChanged);
    };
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
    if (this.getState(input).submitting) {
      return false;
    }

    const data: IAIChatInputValidation = { input, prompt, hasContent: prompt.trim().length > 0, valid: true };
    this.onValidate.execute(data);

    return data.hasContent && data.valid;
  }

  async submit(input: IAIChatInputContext, prompt: string): Promise<AiSendChatMessageInfoFragment | undefined> {
    if (!this.canSubmit(input, prompt) || this.aiChatConversationsService.processing) {
      return;
    }

    const state = this.getState(input);
    state.setSubmitting(true);

    try {
      return await this.submitDraft(input, prompt);
    } finally {
      state.setSubmitting(false);
    }
  }

  private async submitDraft(input: IAIChatInputContext, prompt: string): Promise<AiSendChatMessageInfoFragment | undefined> {
    const data: IAIChatInputSubmission = { input, prompt: prompt.trim() };
    const context = new ExecutionContext(data);
    this.onPrepareSubmit.execute(data, context);

    if (ExecutorInterrupter.isInterrupted(context)) {
      return;
    }

    let conversationId = input.conversationId;

    if (!isNotNullDefined(conversationId)) {
      const conversation = await this.aiChatConversationsService.createConversation(input.connectionKey ?? null);
      conversationId = conversation.id;
    }

    return await this.aiChatMessageService.sendMessage(conversationId, data.prompt, context);
  }

  private getStateKey(input: Pick<IAIChatInputContext, 'conversationId' | 'connectionKey'>, conversationId = input.conversationId): string {
    return JSON.stringify([conversationId, input.connectionKey?.projectId, input.connectionKey?.connectionId]);
  }
}
