/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import {
  getChatConversationScope,
  getUserConnectionAiScope,
  getUserConnectionAiSettings,
  GraphQLRequestAdmission,
  saveUserConnectionAiSettings,
  sessionGraphQLTransport,
  updateChatConversation,
} from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export const connectionAiClient = GraphQLClient.make(
  GraphQLGroup.make(
    getUserConnectionAiSettings,
    getUserConnectionAiScope,
    saveUserConnectionAiSettings,
    getChatConversationScope,
    updateChatConversation,
  ),
);

type Operation<A, E> = (api: Effect.Success<typeof connectionAiClient>) => Effect.Effect<A, E>;

export class UnconfirmedAiWrite extends Error {
  constructor(cause: unknown) {
    super('The AI settings change was sent, but its outcome could not be confirmed', { cause });
  }
}

export function captureAiTransport(
  session: EffectSession,
  isOwner: () => boolean,
): {
  readonly current: () => boolean;
  read<A, E>(operation: Operation<A, E>, admitted: () => boolean): Effect.Effect<A, E | Error>;
  write<A, E>(operation: Operation<A, E>, admitted: () => boolean): Promise<A>;
} {
  const transport = session.active ? session.registry.get(sessionGraphQLTransport) : null;
  const current = () => session.active && isOwner() && transport !== null && session.registry.get(sessionGraphQLTransport) === transport;

  const request = <A, E>(operation: Operation<A, E>, admitted: () => boolean, onEnter?: () => void) => {
    const enter = () => {
      if (!current() || !admitted()) {
        throw new Error('The AI settings request is no longer admitted');
      }

      onEnter?.();
    };

    return Effect.gen(function* requestAiOperation() {
      if (!transport) {
        return yield* Effect.fail(new Error('The AI settings session has no transport'));
      }

      return yield* connectionAiClient.pipe(
        Effect.flatMap(operation),
        Effect.provide(transport.protocolLayer),
        Effect.provideService(GraphQLRequestAdmission, { enter }),
      );
    });
  };

  return {
    current,
    read<A, E>(operation: Operation<A, E>, admitted: () => boolean): Effect.Effect<A, E | Error> {
      return request(operation, admitted);
    },
    async write<A, E>(operation: Operation<A, E>, admitted: () => boolean): Promise<A> {
      let dispatched = false;

      try {
        return await Effect.runPromise(
          request(operation, admitted, () => {
            dispatched = true;
          }),
        );
      } catch (cause) {
        throw dispatched ? new UnconfirmedAiWrite(cause) : cause;
      }
    },
  };
}
