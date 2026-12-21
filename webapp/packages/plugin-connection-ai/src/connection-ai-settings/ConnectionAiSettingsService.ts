/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Effect } from 'effect';
import { createElement } from 'react';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';
import type { IConnectionFormProps } from '@cloudbeaver/plugin-connections';
import { injectable } from '@cloudbeaver/core-di';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import { readConnectionEvidence, isConnectionInfoParamEqual } from '@cloudbeaver/core-connections';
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
    private readonly aiChatConversationsResource: AIChatConversationsResource,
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
        const ownsConversation = this.aiChatConversationsResource.captureOwner();
        const ownsSend = contexts.getContext(messageSendIsCurrent);
        const conversation = this.aiChatConversationsResource.get(data.data.conversationId);
        const current = () =>
          access.current() &&
          ownsSend() &&
          ownsConversation() &&
          !!conversation?.dataSourceId &&
          isConnectionInfoParamEqual(key, conversation.dataSourceId) &&
          this.aiChatConversationsResource.isCurrentRow(conversation);

        const evidence = await Effect.runPromise(readConnectionEvidence(access.session, key));
        const { connection } = evidence;

        if (!current() || !evidence.isCurrent()) {
          ExecutorInterrupter.interrupt(contexts);
          return;
        }

        if (connection.canEdit) {
          const info = await access.loadSettings();
          const admitted = () => current() && info.isCurrent() && evidence.isCurrent();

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

    const panel: TabContainerPanelComponent<IConnectionFormProps> = props =>
      createElement(ConnectionAiForm, { ...props, info: this.connectionInfoAiResource });

    this.connectionFormService.parts.add({
      key: this.key,
      name: 'plugin_connection_form_ai_name',
      title: 'plugin_connection_form_ai_name',
      icon: '/icons/core_blocks_sparkles.svg',
      order: 7,
      stateGetter: context => () => getConnectionAiPart(context.formState, this.connectionInfoAiResource),
      getLoader: () => [this.serverConfigResource.loaderState()],
      isHidden: (_, context) => !context || !this.isAiEnabled(),
      panel: () => panel,
    });
  }

  private isAiEnabled(): boolean {
    return this.serverConfigResource.isFeatureEnabled(FEATURE_AI_ID);
  }
}
