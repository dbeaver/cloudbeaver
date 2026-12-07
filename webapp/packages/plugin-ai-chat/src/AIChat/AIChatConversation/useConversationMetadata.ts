/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ErrorContext } from '@cloudbeaver/core-blocks';
import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useCallback, useContext, useEffect } from 'react';

import { AIChatConversationsResource, type AIChatConversationInfo } from './AIChatConversationsResource.js';
import { conversationHistoryKey, ConversationReadSuperseded } from './conversationMetadata.js';

export function useConversation(conversationId: string | null): AIChatConversationInfo | undefined {
  const aiChatConversationsResource = useService(AIChatConversationsResource);
  const metadata = aiChatConversationsResource.metadata;
  const row = conversationId === null ? undefined : metadata?.row(conversationId);
  const read = useCallback(
    () => (conversationId === null ? Promise.resolve() : aiChatConversationsResource.load(conversationId)),
    [aiChatConversationsResource, conversationId],
  );

  useConversationRead(aiChatConversationsResource, row?.deleted ? undefined : row?.snapshot, read);

  return row?.snapshot.value;
}

export function useConversationHistory(connectionKey?: IConnectionInfoParams): AIChatConversationInfo[] {
  const aiChatConversationsResource = useService(AIChatConversationsResource);
  const metadata = aiChatConversationsResource.metadata;
  const history = metadata?.history(conversationHistoryKey(connectionKey));
  const projectId = connectionKey?.projectId;
  const connectionId = connectionKey?.connectionId;
  const read = useCallback(
    () => aiChatConversationsResource.loadHistory(projectId !== undefined && connectionId !== undefined ? { projectId, connectionId } : undefined),
    [aiChatConversationsResource, projectId, connectionId],
  );

  useConversationRead(aiChatConversationsResource, history?.snapshot, read);

  return aiChatConversationsResource.getHistory(connectionKey);
}

function useConversationRead(
  resource: AIChatConversationsResource,
  snapshot: { value?: unknown; fresh?: boolean; failure?: unknown; revision: number } | undefined,
  read: () => Promise<unknown>,
): void {
  const session = useEffectSession();
  const metadata = resource.metadata;
  const errorContext = useContext(ErrorContext);
  const load = useCallback(
    async function loadConversation() {
      const current = () => !!metadata && resource.metadata === metadata;

      if (current()) {
        try {
          await read();
        } catch (cause) {
          if (current() && !(cause instanceof ConversationReadSuperseded)) {
            errorContext?.catch(new LoadingError(() => void loadConversation(), undefined, { cause }));
          }
        }
      }
    },
    [resource, metadata, read, errorContext],
  );

  const active = snapshot !== undefined;
  const canLoad = active && !snapshot.fresh && snapshot.failure === undefined;
  const revision = snapshot?.revision;

  useEffect(() => (active ? resource.retain() : undefined), [resource, session, metadata, active]);

  useEffect(() => {
    if (canLoad) {
      void load();
    }
  }, [session, canLoad, revision, load]);

  if (canLoad && snapshot.value === undefined) {
    throw Promise.resolve().then(load);
  }
}
