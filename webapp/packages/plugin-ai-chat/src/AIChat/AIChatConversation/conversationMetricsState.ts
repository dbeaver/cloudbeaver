/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ResourceKeyUtils, type ResourceKey, type ResourceKeySimple } from '@cloudbeaver/core-resource';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type getChatConversationMetrics, GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect, Exit, Fiber, Option, Queue } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { AIChatMessagesResource } from '../AIChatMessage/AIChatMessagesResource.js';
import type { AIChatConversationsResource } from './AIChatConversationsResource.js';
import { readConversationMetrics } from './readConversationMetrics.js';

export type ConversationMetrics = getChatConversationMetrics.Result['result']['metrics'];

type MetricsResult = AsyncResult.AsyncResult<ConversationMetrics, unknown>;

function createMetricsQuery(
  session: EffectSession,
  conversations: AIChatConversationsResource,
  messages: AIChatMessagesResource,
  conversationId: string,
): Atom.Atom<MetricsResult> {
  return Atom.make(get => {
    let observing = true;

    const observe = Effect.scoped(
      Effect.gen(function* observeMetrics() {
        yield* Effect.yieldNow;
        const wake = yield* Queue.sliding<void>(1);
        let removed = false;

        const refresh = () => {
          if (observing && session.active) {
            Queue.offerUnsafe(wake, undefined);
          }
        };

        const matches = (key: ResourceKey<string>) => ResourceKeyUtils.some(key, id => id === conversationId);
        const invalidated = (key: ResourceKey<string>) => {
          if (!removed && matches(key)) {
            refresh();
          }
        };

        const deleted = (key: ResourceKeySimple<string>) => {
          if (matches(key)) {
            removed = true;
            refresh();
          }
        };

        const streamEnded: Parameters<typeof messages.onMessageStream.addHandler>[0] = ({ param, state }) => {
          if (!removed && state === 'end' && param.conversationId === conversationId) {
            refresh();
          }
        };

        yield* Effect.acquireRelease(
          Effect.sync(() => {
            conversations.onDataOutdated.addHandler(invalidated);
            conversations.onItemDelete.addHandler(deleted);
            messages.onMessageStream.addHandler(streamEnded);
            refresh();
          }),
          () =>
            Effect.sync(() => {
              messages.onMessageStream.removeHandler(streamEnded);
              conversations.onItemDelete.removeHandler(deleted);
              conversations.onDataOutdated.removeHandler(invalidated);
            }),
        );

        const enter = () => {
          if (!session.active || !observing || removed) {
            throw new Error('The conversation metrics request is no longer active');
          }
        };

        const load = Effect.gen(function* loadMetrics() {
          const transport = session.registry.get(sessionGraphQLTransport);

          if (!transport) {
            return null;
          }

          yield* Effect.try(enter);
          yield* Effect.tryPromise(() => conversations.load(conversationId));
          yield* Effect.try(enter);

          return yield* readConversationMetrics(conversationId).pipe(
            Effect.provide(transport.protocolLayer),
            Effect.provideService(GraphQLRequestAdmission, { enter }),
          );
        });

        const read = Effect.gen(function* settleMetrics() {
          yield* Queue.take(wake);

          if (removed) {
            get.setSelf(AsyncResult.success(null));
            return;
          }

          const result = yield* Effect.exit(load);

          if (!observing || !session.active) {
            return;
          }

          const previous = get.self<MetricsResult>();
          const acknowledged =
            !removed && Exit.isSuccess(result) && result.value === null
              ? Exit.succeed(Option.getOrNull(Option.flatMap(previous, AsyncResult.value)))
              : result;

          get.setSelf(AsyncResult.fromExitWithPrevious(removed ? Exit.succeed(null) : acknowledged, previous));
        });

        yield* Effect.forever(read);
      }),
    );

    const fiber = Effect.runFork(session.run(observe));
    get.addFinalizer(() => {
      observing = false;
      Effect.runFork(Fiber.interrupt(fiber));
    });

    return AsyncResult.initial<ConversationMetrics, unknown>();
  });
}

const unavailable = Atom.make<MetricsResult>(AsyncResult.success(null));
const queries = new WeakMap<EffectSession, (conversationId: string) => Atom.Atom<MetricsResult>>();

export function conversationMetricsQuery(
  session: EffectSession | null,
  conversations: AIChatConversationsResource,
  messages: AIChatMessagesResource,
  conversationId: string,
): Atom.Atom<MetricsResult> {
  if (!session?.active) {
    return unavailable;
  }

  let byConversation = queries.get(session);

  if (!byConversation) {
    byConversation = Atom.family((id: string) => createMetricsQuery(session, conversations, messages, id));
    queries.set(session, byConversation);
  }

  return byConversation(conversationId);
}
