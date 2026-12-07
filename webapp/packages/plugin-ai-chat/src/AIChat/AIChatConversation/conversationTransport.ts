/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { AiDatabaseScope, UpdateChatConversationMutation } from '@cloudbeaver/core-sdk';
import {
  cancelConversation,
  createChatConversation,
  deleteChatConversation,
  deleteChatConversationMessage,
  getChatConversation,
  getChatConversationMessages,
  getChatConversations,
  GraphQLRequestAdmission,
  sendConversationMessage,
  sessionGraphQLTransport,
  updateChatConversation,
} from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup, type GraphQLProtocol } from 'effect/graphql';

import type { AIChatConversationInfo } from './AIChatConversationsResource.js';

const client = GraphQLClient.make(
  GraphQLGroup.make(
    getChatConversations,
    getChatConversation,
    createChatConversation,
    updateChatConversation,
    deleteChatConversation,
    cancelConversation,
    getChatConversationMessages,
    deleteChatConversationMessage,
    sendConversationMessage,
  ),
);

type ConversationClient = Effect.Success<typeof client>;
type ConversationRequest<A, E> = (api: ConversationClient) => Effect.Effect<A, E>;

interface ConversationTransport {
  readonly isCurrent: () => boolean;
  readonly assertCurrent: () => void;
  read<A, E>(operation: ConversationRequest<A, E>, admitted?: () => boolean): Promise<A>;
  write<A, E>(operation: ConversationRequest<A, E>, canDispatch?: () => boolean): Promise<A>;
  writeOperation<A, E>(operation: Effect.Effect<A, E, GraphQLProtocol.GraphQLProtocol>, canDispatch?: () => boolean): Promise<A>;
  publish<A>(acknowledgement: A, publish: (acknowledgement: A) => A): A;
}

export class UnconfirmedConversationWrite extends Error {
  constructor(cause: unknown) {
    super('The conversation operation was sent, but its outcome could not be confirmed', { cause });
  }
}

export class ConversationPublicationError extends Error {
  constructor(
    readonly acknowledgement: unknown,
    cause: unknown,
  ) {
    super('The conversation operation was acknowledged, but its result could not be published', { cause });
  }
}

export function captureConversationTransport(session: EffectSession | undefined, ownerIsCurrent: () => boolean): ConversationTransport {
  const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;
  const isCurrent = () => !!session?.active && !!transport && ownerIsCurrent() && session.registry.get(sessionGraphQLTransport) === transport;
  const assertCurrent = () => {
    if (!isCurrent()) {
      throw new Error('The conversation session is no longer current');
    }
  };

  const request = <A, E>(operation: Effect.Effect<A, E, GraphQLProtocol.GraphQLProtocol>, enter: () => void) =>
    Effect.gen(function* runConversationRequest() {
      yield* Effect.try(assertCurrent);

      if (!transport) {
        return yield* Effect.fail(new Error('The conversation session has no GraphQL transport'));
      }

      return yield* operation.pipe(Effect.provide(transport.protocolLayer), Effect.provideService(GraphQLRequestAdmission, { enter }));
    });

  async function writeOperation<A, E>(operation: Effect.Effect<A, E, GraphQLProtocol.GraphQLProtocol>, canDispatch?: () => boolean): Promise<A> {
    let dispatched = false;

    try {
      return await Effect.runPromise(
        request(operation, () => {
          assertCurrent();

          if (canDispatch && !canDispatch()) {
            throw new Error('The conversation operation is no longer current');
          }

          dispatched = true;
        }),
      );
    } catch (cause) {
      throw dispatched ? new UnconfirmedConversationWrite(cause) : cause;
    }
  }

  return {
    isCurrent,
    assertCurrent,
    async read<A, E>(operation: ConversationRequest<A, E>, admitted?: () => boolean): Promise<A> {
      const enter = () => {
        assertCurrent();

        if (admitted && !admitted()) {
          throw new Error('The conversation read is no longer current');
        }
      };

      enter();
      const result = await Effect.runPromise(session!.run(request(Effect.flatMap(client, operation), enter)));
      enter();

      return result;
    },
    write: (operation, canDispatch) => writeOperation(Effect.flatMap(client, operation), canDispatch),
    writeOperation,
    publish<A>(acknowledgement: A, publish: (acknowledgement: A) => A): A {
      if (!isCurrent()) {
        return acknowledgement;
      }

      try {
        return publish(acknowledgement);
      } catch (cause) {
        throw new ConversationPublicationError(acknowledgement, cause);
      }
    },
  };
}

export function toConversation(conversation: getChatConversation.Result['conversation']): AIChatConversationInfo {
  const { dataSourceId, promptGeneratorId, profile, settings, ...rest } = conversation;
  return {
    ...rest,
    dataSourceId: dataSourceId ?? undefined,
    promptGeneratorId: promptGeneratorId ?? undefined,
    profile: profile ?? undefined,
    settings: settings ? { metaTransferConfirmed: settings.metaTransferConfirmed, customObjectIds: settings.customObjectIds?.slice() } : undefined,
  };
}

export function toUpdatedConversation(conversation: updateChatConversation.Result['conversation']): UpdateChatConversationMutation['conversation'] {
  const metadata = toConversation(conversation);
  const settings = metadata.settings;
  const scope = conversation.settings?.scope;

  return { ...metadata, settings: settings && { ...settings, scope: scope === null ? undefined : (scope as AiDatabaseScope | undefined) } };
}
