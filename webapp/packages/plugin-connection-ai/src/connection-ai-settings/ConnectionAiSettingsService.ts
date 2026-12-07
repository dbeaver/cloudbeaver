/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { injectable } from '@cloudbeaver/core-di';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { ConnectionInfoResource, isConnectionInfoParamEqual } from '@cloudbeaver/core-connections';
import { ConnectionFormService } from '@cloudbeaver/plugin-connections';
import { getConnectionAiPart } from './getConnectionAiPart.js';
import { FEATURE_AI_ID, ServerConfigResource } from '@cloudbeaver/core-root';
import { AIChatConversationsResource, AIChatMessageService, messageSendIsCurrent } from '@cloudbeaver/plugin-ai-chat';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { ExecutorInterrupter } from '@cloudbeaver/core-executor';

import { ConnectionInfoAiResource } from '../ConnectionInfoAiResource.js';

const ConnectionAiForm = importLazyComponent(() => import('./ConnectionAiForm.js').then(m => m.ConnectionAiForm));

@injectable(() => [
  ConnectionFormService,
  ServerConfigResource,
  ConnectionInfoAiResource,
  AIChatMessageService,
  AIChatConversationsResource,
  ConnectionInfoResource,
  CommonDialogService,
  LocalizationService,
])
export class ConnectionAiSettingsService {
  private readonly key: string;
  constructor(
    private readonly connectionFormService: ConnectionFormService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly connectionInfoAiResource: ConnectionInfoAiResource,
    private readonly aiChatMessageService: AIChatMessageService,
    private readonly conversations: AIChatConversationsResource,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly commonDialogService: CommonDialogService,
    private readonly localizationService: LocalizationService,
  ) {
    this.key = 'ai';
  }

  register(): void {
    this.aiChatMessageService.onMessageSend.addHandler(async (data, contexts) => {
      if (data.stage === 'before' && this.isAiEnabled() && data.data.connectionKey) {
        const key = data.data.connectionKey;
        const access = this.connectionInfoAiResource.require(key);
        const ownsConversation = this.conversations.captureOwner();
        const ownsSend = contexts.getContext(messageSendIsCurrent);
        const conversation = this.conversations.get(data.data.conversationId);
        const current = () =>
          access.current() &&
          ownsSend() &&
          ownsConversation() &&
          !!conversation?.dataSourceId &&
          isConnectionInfoParamEqual(key, conversation.dataSourceId) &&
          this.conversations.isCurrentRow(conversation);

        const connection = await this.connectionInfoResource.load(key);

        if (!current() || !connection || this.connectionInfoResource.get(key) !== connection) {
          ExecutorInterrupter.interrupt(contexts);
          return;
        }

        if (connection.canEdit) {
          const info = await access.loadSettings();
          const admitted = () => current() && info.isCurrent() && this.connectionInfoResource.get(key) === connection;

          if (!admitted()) {
            ExecutorInterrupter.interrupt(contexts);
            return;
          }

          if (!info.value.metaTransferConfirmed) {
            const { status } = await this.commonDialogService.open(ConfirmationDialog, {
              title: 'plugin_ai_chat_metadata_transfer_confirmation_title',
              message: 'plugin_ai_chat_metadata_transfer_confirmation_message',
              confirmActionText: 'plugin_ai_chat_metadata_transfer_confirmation',
              size: 'medium',
            });

            if (status !== DialogueStateResult.Resolved || !admitted() || access.settings.current !== info) {
              ExecutorInterrupter.interrupt(contexts);
              return;
            }

            const updated = await access.save(
              {
                metaTransferConfirmed: true,
              },
              admitted,
            );

            if (!admitted()) {
              ExecutorInterrupter.interrupt(contexts);
              return;
            }

            if (!updated.metaTransferConfirmed) {
              throw new Error(this.localizationService.translate('plugin_ai_chat_metadata_transfer_rejection'));
            }
          }
        }
      }
    });

    this.connectionFormService.parts.add({
      key: this.key,
      name: 'plugin_connection_form_ai_name',
      title: 'plugin_connection_form_ai_name',
      icon: '/icons/core_blocks_sparkles.svg',
      order: 7,
      stateGetter: context => () => getConnectionAiPart(context.formState),
      getLoader: () => [this.serverConfigResource.loaderState()],
      isHidden: (_, context) => !context || !this.isAiEnabled(),
      panel: () => ConnectionAiForm,
    });
  }

  private isAiEnabled(): boolean {
    return this.serverConfigResource.isFeatureEnabled(FEATURE_AI_ID);
  }
}
