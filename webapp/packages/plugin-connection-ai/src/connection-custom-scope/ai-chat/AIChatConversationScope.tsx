/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { useContext, useMemo } from 'react';

import { MenuItemRadio, MenuGroup, MenuGroupLabel } from '@dbeaver/ui-kit';
import { useSessionNotifications, useSessionDialogs, RadioIndicator, useAutoLoad, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { readConnectionEvidence, ConnectionsManagerService, useConnectionContainers } from '@cloudbeaver/core-connections';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { Effect } from 'effect';
import { DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NodeManagerUtils } from '@cloudbeaver/core-navigation-tree';
import { AiDatabaseScope } from '@cloudbeaver/core-sdk';

import { AIChatConversationsService, AIChatContext, type IAIChatConversationMenuProps } from '@cloudbeaver/plugin-ai-chat';

import { ConversationScope } from './ConversationScope.js';
import { ConnectionInfoAiResource } from '../../ConnectionInfoAiResource.js';
import { AiScopeDialog } from '../AiScopeDialogLazy.js';

interface IScopeItem {
  id: AiDatabaseScope;
  label: string;
}

export const AIChatConversationScope = observer<IAIChatConversationMenuProps>(function AIChatConversationScope({ conversation }) {
  const context = useContext(AIChatContext);
  const { catalog, schema, disabled } = context;
  const translate = useTranslate();
  const notificationService = useSessionNotifications();
  const connectionsManagerService = useService(ConnectionsManagerService);
  const session = useEffectSession();
  const connectionInfoAiResource = useService(ConnectionInfoAiResource);
  const commonDialogService = useSessionDialogs();
  const aiChatConversationsService = useService(AIChatConversationsService);
  const conversationScope = useService(ConversationScope);

  const container = useConnectionContainers(conversation.dataSourceId ?? null);
  const edit = conversationScope.capture(conversation);
  const currentScope = edit?.query.current;
  useAutoLoad(AIChatConversationScope, edit ? [edit.loader] : [], true, false, true);

  async function selectScope(scope: AiDatabaseScope) {
    const key = conversation.dataSourceId;

    if (!session?.active || !key || !edit || !currentScope) {
      return;
    }

    try {
      const access = connectionInfoAiResource.require(key);
      const current = () => access.current() && edit.current() && aiChatConversationsService.currentConversationId === conversation.id;
      const connectionEvidence = await Effect.runPromise(readConnectionEvidence(session, key));
      const admitted = () => current() && connectionEvidence.isCurrent() && connectionEvidence.connection.connected;

      if (!admitted()) {
        return;
      }

      if (scope === AiDatabaseScope.Custom) {
        const connection = await connectionsManagerService.requireConnection(key);

        if (!connection || !admitted()) {
          return;
        }

        const settings = await access.loadSettings(true);
        const allowedScope = settings.value.scope === AiDatabaseScope.Custom ? await access.loadScope(true) : null;
        const allowSelection = () =>
          admitted() &&
          settings.isCurrent() &&
          access.settings.current === settings &&
          (!allowedScope || (allowedScope.isCurrent() && access.scope.current === allowedScope));

        if (!allowSelection()) {
          return;
        }

        const { status, result } = await commonDialogService.open(AiScopeDialog, {
          rootId: connection.nodePath ?? NodeManagerUtils.connectionIdToConnectionNodeId(key.projectId, key.connectionId),
          selectedIds: conversation.settings?.customObjectIds ?? [],
          title: 'plugin_ai_chat_scope_custom_dialog_title',
          allowedIds: allowedScope ? (allowedScope.value.customObjectIds?.slice() ?? []) : null,
        });

        if (status !== DialogueStateResult.Resolved || !result || !allowSelection()) {
          return;
        }

        await edit.save(scope, result, allowSelection);
      } else {
        await edit.save(scope, undefined, admitted);
      }
    } catch (exception: any) {
      if (session.active && edit.current()) {
        notificationService.logException(exception, 'plugin_ai_chat_scope_change_fail');
      }
    }
  }

  const scopes = useMemo(() => {
    const result: IScopeItem[] = [{ id: AiDatabaseScope.CurrentDatasource, label: translate('plugin_ai_chat_scope_connection') }];
    const fallback = translate('ui_not_selected');

    if (container?.supportsCatalogChange) {
      const defaultValue = container.defaultCatalog ?? fallback;
      result.push({ id: AiDatabaseScope.CurrentDatabase, label: `${translate('plugin_ai_chat_scope_database')} (${catalog ?? defaultValue})` });
    }

    if (container?.supportsSchemaChange) {
      const defaultValue = container.defaultSchema ?? fallback;
      result.push({ id: AiDatabaseScope.CurrentSchema, label: `${translate('plugin_ai_chat_scope_schema')} (${schema ?? defaultValue})` });
    }

    result.push({ id: AiDatabaseScope.Custom, label: translate('plugin_ai_chat_scope_custom') });

    return result;
  }, [container, catalog, schema, translate]);

  return (
    <MenuGroup className="tw:flex tw:flex-col tw:gap-1">
      <MenuGroupLabel>{translate('plugin_ai_chat_scope_change')}</MenuGroupLabel>

      {scopes.map(scope => {
        const isCurrent = currentScope?.value === scope.id;
        const label = scope.label;

        return (
          <MenuItemRadio
            key={scope.id}
            value={label}
            name={scope.id}
            aria-label={label}
            title={label}
            checked={isCurrent}
            disabled={disabled || !currentScope}
            className="tw:min-h-7"
            hideOnClick={scope.id === AiDatabaseScope.Custom}
            onClick={() => selectScope(scope.id)}
          >
            <div className="tw:flex tw:items-center tw:gap-2 tw:overflow-hidden">
              <RadioIndicator size="small" checked={isCurrent} />
              <span className="tw:truncate">{label}</span>
            </div>
          </MenuItemRadio>
        );
      })}
    </MenuGroup>
  );
});
