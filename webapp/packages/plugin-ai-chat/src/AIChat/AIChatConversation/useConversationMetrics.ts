/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomRefresh, useAtomSuspense } from '@effect/atom-react';
import { Cause } from 'effect';

import { AIChatMessagesResource } from '../AIChatMessage/AIChatMessagesResource.js';
import { AIChatConversationsResource } from './AIChatConversationsResource.js';
import { conversationMetricsQuery, type ConversationMetrics } from './conversationMetricsState.js';

export function useConversationMetrics(conversationId: string): ConversationMetrics {
  const session = useEffectSession();
  const aiChatConversationsResource = useService(AIChatConversationsResource);
  const aiChatMessagesResource = useService(AIChatMessagesResource);
  const query = conversationMetricsQuery(session, aiChatConversationsResource, aiChatMessagesResource, conversationId);
  const refresh = useAtomRefresh(query);
  const result = useAtomSuspense(query, { includeFailure: true });

  const retry = () => {
    if (session?.active) {
      refresh();
    }
  };

  if (result._tag === 'Failure') {
    throw new LoadingError(retry, undefined, { cause: Cause.squash(result.cause) });
  }

  return result.value;
}
