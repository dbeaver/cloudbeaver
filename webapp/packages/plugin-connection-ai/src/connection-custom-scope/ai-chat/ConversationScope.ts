/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { isConnectionInfoParamEqual } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { isResourceAlias, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { AiDatabaseScope } from '@cloudbeaver/core-sdk';
import { LoadingError, type ILoadableState } from '@cloudbeaver/core-utils';
import { AIChatConversationsResource, type AIChatConversationInfo } from '@cloudbeaver/plugin-ai-chat';
import { Effect } from 'effect';

import { AiMetadataQuery } from '../../aiMetadataQuery.js';
import { captureAiTransport, UnconfirmedAiWrite } from '../../connectionAiTransport.js';

type Entry = { query: AiMetadataQuery<AiDatabaseScope | null>; writing: boolean };

@injectable(() => [EffectCompatibilityBootstrap, AIChatConversationsResource])
export class ConversationScope {
  private readonly sessions = new WeakMap<EffectSession, Map<string, Entry>>();

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly aiChatConversationsResource: AIChatConversationsResource,
  ) {}

  register(): () => void {
    const conversations = this.aiChatConversationsResource;
    const outdated: Parameters<typeof conversations.onDataOutdated.addHandler>[0] = keys => {
      const session = this.effects.applicationIfInitialized?.current;
      const entries = session && this.sessions.get(session);

      if (entries) {
        ResourceKeyUtils.forEach(keys, key => {
          if (isResourceAlias(key)) {
            for (const { query } of entries.values()) {
              query.invalidate();
            }
          } else {
            entries.get(key)?.query.invalidate();
          }
        });
      }
    };

    const deleted: Parameters<typeof conversations.onItemDelete.addHandler>[0] = keys => {
      const session = this.effects.applicationIfInitialized?.current;
      const entries = session && this.sessions.get(session);
      ResourceKeyUtils.forEach(keys, id => {
        const previous = entries?.get(id);
        entries?.delete(id);
        previous?.query.invalidate();
      });
    };

    conversations.onDataOutdated.addHandler(outdated);
    conversations.onItemDelete.addHandler(deleted);

    return () => {
      conversations.onDataOutdated.removeHandler(outdated);
      conversations.onItemDelete.removeHandler(deleted);
    };
  }

  capture(conversation: AIChatConversationInfo):
    | {
        readonly query: Entry['query'];
        readonly loader: ILoadableState;
        readonly current: () => boolean;
        readonly save: (scope: AiDatabaseScope, customObjectIds: string[] | undefined, admitted: () => boolean) => Promise<void>;
      }
    | undefined {
    const session = this.effects.applicationIfInitialized?.current;
    const conversationId = conversation.id;
    const dataSourceId = conversation.dataSourceId;

    if (!session?.active || !dataSourceId || !this.aiChatConversationsResource.isCurrentRow(conversation)) {
      return;
    }

    const ownsSession = this.aiChatConversationsResource.captureOwner();
    const request = captureAiTransport(session, ownsSession);
    const current = () => request.current() && this.aiChatConversationsResource.isCurrentRow(conversation);
    const entry = this.entry(session, conversationId);
    const { query } = entry;
    const load = async (force = false) => {
      await query.load(
        Effect.gen(function* readConversationScope() {
          const { result } = yield* request.read(
            api => api.getChatConversationScope({ conversationId }),
            () => current() && !entry.writing,
          );

          if (result.id !== conversationId) {
            return yield* Effect.fail(new Error('The scope response does not match the requested conversation'));
          }

          return { value: (result.settings?.scope as AiDatabaseScope | undefined) ?? null, isCurrent: current };
        }),
        force,
        current,
      );
    };

    const loader: ILoadableState = {
      get exception() {
        const cause = query.snapshot.error;
        return cause ? new LoadingError(() => void load(true).catch(() => {}), undefined, { cause }) : null;
      },
      isLoaded: () => !!query.current,
      isLoading: () => query.snapshot.pending === true,
      isError: () => !!query.snapshot.error,
      load: () => load(),
      reload: () => load(true),
    };

    return {
      query,
      loader,
      current,
      save: async (scope: AiDatabaseScope, customObjectIds: string[] | undefined, admitted: () => boolean) => {
        if (entry.writing || !query.current || query.snapshot.pending) {
          throw new Error('The conversation scope does not have current edit evidence');
        }

        const settings = { scope, customObjectIds: customObjectIds?.slice() };
        entry.writing = true;

        try {
          const result = await request.write(
            api =>
              api
                .updateChatConversation({ conversationId, config: { settings } })
                .pipe(
                  Effect.flatMap(({ conversation: updated }) =>
                    updated.id === conversationId && updated.dataSourceId && isConnectionInfoParamEqual(updated.dataSourceId, dataSourceId)
                      ? Effect.succeed(updated)
                      : Effect.fail(new Error('The scope change response does not match the requested conversation and connection')),
                  ),
                ),
            () => current() && admitted(),
          );

          if (current() && admitted()) {
            const metadata = result.settings
              ? {
                  metaTransferConfirmed: result.settings.metaTransferConfirmed,
                  customObjectIds: result.settings.customObjectIds?.slice(),
                }
              : undefined;

            const published = this.aiChatConversationsResource.publishUpdate({ ...conversation, settings: metadata });
            query.accept({
              value: (result.settings?.scope as AiDatabaseScope | undefined) ?? null,
              isCurrent: () => request.current() && this.aiChatConversationsResource.isCurrentRow(published),
            });
          } else if (request.current() && this.aiChatConversationsResource.get(conversationId)) {
            query.invalidate();
            this.aiChatConversationsResource.markOutdated(conversationId);
          }
        } catch (cause) {
          if (cause instanceof UnconfirmedAiWrite && request.current() && this.aiChatConversationsResource.get(conversationId)) {
            query.invalidate();
            this.aiChatConversationsResource.markOutdated(conversationId);
          }

          throw cause;
        } finally {
          entry.writing = false;
        }
      },
    };
  }

  private entry(session: EffectSession, conversationId: string): Entry {
    let entries = this.sessions.get(session);

    if (!entries) {
      entries = new Map();
      this.sessions.set(session, entries);
    }

    let entry = entries.get(conversationId);

    if (!entry) {
      entry = { query: new AiMetadataQuery(session, 'AI conversation scope'), writing: false };
      entries.set(conversationId, entry);
    }

    return entry;
  }
}
