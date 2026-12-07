/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { GetChatConversationMetricsGraphQLGroup } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

export const readConversationMetrics = Effect.fnUntraced(function* readMetrics(conversationId: string) {
  const client = yield* GraphQLClient.make(GetChatConversationMetricsGraphQLGroup);
  const { result } = yield* client.getChatConversationMetrics({ conversationId });

  if (result.id !== conversationId) {
    return yield* Effect.fail(new Error('The metrics response does not match the requested conversation'));
  }

  return result.metrics;
});
