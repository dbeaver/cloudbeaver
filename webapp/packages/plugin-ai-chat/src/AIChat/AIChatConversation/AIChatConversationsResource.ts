/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { Executor, ExecutorInterrupter, SyncExecutor } from '@cloudbeaver/core-executor';
import {
  CachedMapAllKey,
  isResourceAlias,
  resourceKeyList,
  resourceKeyListAliasFactory,
  ResourceKeyUtils,
  type ResourceKey,
} from '@cloudbeaver/core-resource';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { AiChatConversationFragment, AiChatConversationInput } from '@cloudbeaver/core-sdk';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import { createAtom, observable, runInAction } from 'mobx';

import type { EAIConversationPromptGeneratorId } from '../../EAIConversationPromptGeneratorId.js';
import { conversationHistoryKey, ConversationMetadata, ConversationReadSuperseded } from './conversationMetadata.js';
import { captureConversationTransport, toConversation, toUpdatedConversation, UnconfirmedConversationWrite } from './conversationTransport.js';

export type AIChatConversationInfo = Omit<AiChatConversationFragment, 'messages'>;
export type AIChatConversationConfig = AiChatConversationInput;

export const ChatConversationConnectionKey = resourceKeyListAliasFactory(
  '@ai-chat-conversations/connection',
  (connectionKey?: IConnectionInfoParams) => ({ connectionKey }),
);

type HistoryKey = ReturnType<typeof ChatConversationConnectionKey>;

const conversationMetadata = Atom.make(() => {
  const observation = createAtom('AI conversation metadata');
  const store = new ConversationMetadata(
    apply =>
      runInAction(() => {
        const value = apply();
        observation.reportChanged();

        return value;
      }),
    row => observable(row),
  );

  return { observation, store };
}).pipe(Atom.keepAlive);

export class AIChatConversationsResource {
  readonly beforeLoad = new Executor<string | HistoryKey>();
  readonly onItemDelete = new SyncExecutor<string>();
  readonly onDataOutdated = new SyncExecutor<ResourceKey<string>>();
  readonly onDemandChanged = new SyncExecutor<boolean>();
  private readonly generation = observable.box(0);
  private unsubscribeUserChange?: () => void;
  private unsubscribeSession?: () => void;
  private disposed = false;
  private demand = 0;
  private readonly observation = createAtom(
    'AI conversation session',
    () => {
      const application = this.disposed ? undefined : this.runtime.applicationIfInitialized;

      this.unsubscribeSession = application?.registry.subscribe(application.session, () => {
        if (!this.disposed) {
          this.observation.reportChanged();
        }
      });
    },
    () => this.releaseSessionObservation(),
  );

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly userInfoResource: UserInfoResource,
  ) {}

  register(): void {
    if (this.disposed || this.unsubscribeUserChange) {
      return;
    }

    const userChange = this.userInfoResource.onUserChange;
    const onUserChange = () => {
      if (this.disposed) {
        return;
      }

      const session = this.runtime.applicationIfInitialized?.current;

      runInAction(() => {
        if (session?.active) {
          session.registry.refresh(conversationMetadata);
        }

        this.generation.set(this.generation.get() + 1);
      });
    };

    this.unsubscribeUserChange = () => userChange.removeHandler(onUserChange);
    userChange.addHandler(onUserChange);
  }

  [Symbol.dispose](): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    const hadDemand = this.hasDemand;
    this.demand = 0;
    const unsubscribeUserChange = this.unsubscribeUserChange;
    this.unsubscribeUserChange = undefined;

    runInAction(() => {
      try {
        unsubscribeUserChange?.();
      } finally {
        try {
          this.releaseSessionObservation();
        } finally {
          this.observation.reportChanged();

          if (hadDemand) {
            this.onDemandChanged.execute(false);
          }
        }
      }
    });
  }

  get metadata(): ConversationMetadata | undefined {
    if (this.disposed) {
      return undefined;
    }

    this.observation.reportObserved();
    this.generation.get();
    const session = this.runtime.applicationIfInitialized?.current;
    const metadata = session?.active ? session.registry.get(conversationMetadata) : undefined;
    metadata?.observation.reportObserved();

    return metadata?.store;
  }

  get values(): AIChatConversationInfo[] {
    return [...(this.metadata?.exact.values() ?? [])].flatMap(row => (row.snapshot.value ? [row.snapshot.value] : []));
  }

  get(id: string): AIChatConversationInfo | undefined {
    return this.metadata?.row(id).snapshot.value;
  }

  isDeleted(id: string): boolean {
    return this.metadata?.exact.get(id)?.deleted === true;
  }

  getHistory(connectionKey?: IConnectionInfoParams): AIChatConversationInfo[] {
    const metadata = this.metadata;
    const ids = metadata?.history(conversationHistoryKey(connectionKey)).snapshot.value ?? [];

    return ids.flatMap(id => {
      const row = metadata?.row(id).snapshot.value;
      return row ? [row] : [];
    });
  }

  isCurrentRow(conversation: AIChatConversationInfo): boolean {
    const snapshot = this.metadata?.row(conversation.id).snapshot;
    return snapshot?.fresh === true && snapshot.value === conversation;
  }

  get hasDemand(): boolean {
    return this.demand > 0;
  }

  retain(): () => void {
    if (this.disposed) {
      return () => {};
    }

    this.demand++;

    if (this.demand === 1) {
      this.onDemandChanged.execute(true);
    }

    let retained = true;

    return () => {
      if (retained && !this.disposed) {
        retained = false;
        this.demand--;

        if (!this.hasDemand) {
          this.onDemandChanged.execute(false);
        }
      }
    };
  }

  captureOwner(): () => boolean {
    return this.capture().request.isCurrent;
  }

  hasSuccessfulEmptyHistory(connectionKey?: IConnectionInfoParams): boolean {
    const snapshot = this.metadata?.history(conversationHistoryKey(connectionKey)).snapshot;
    return snapshot?.fresh === true && snapshot.value?.length === 0;
  }

  canAutomaticallyCreate(connectionKey?: IConnectionInfoParams): boolean {
    const metadata = this.metadata;
    const key = conversationHistoryKey(connectionKey);

    return (
      !!metadata && !metadata.pendingCreations.has(key) && !metadata.unconfirmedCreations.has(key) && this.hasSuccessfulEmptyHistory(connectionKey)
    );
  }

  async load(conversationId: string): Promise<AIChatConversationInfo> {
    const { metadata, request } = this.requireOwner();
    const row = metadata.row(conversationId);

    if (row.deleted) {
      throw new ConversationReadSuperseded();
    }

    return await row.load(
      request.isCurrent,
      async current => {
        await this.preflight(conversationId, current);
        const { conversation } = await request.read(api => api.getChatConversation({ conversationId }), current);

        if (conversation.id !== conversationId) {
          throw new Error('The loaded conversation does not match the request');
        }

        return toConversation(conversation);
      },
      conversation => metadata.publishExact(conversation),
    );
  }

  async loadHistory(connectionKey?: IConnectionInfoParams): Promise<void> {
    const { metadata, request } = this.requireOwner();
    const identity = conversationHistoryKey(connectionKey);
    const dataSourceId = connectionKey && { projectId: connectionKey.projectId, connectionId: connectionKey.connectionId };
    const key = ChatConversationConnectionKey(dataSourceId);
    const history = metadata.history(identity);
    const started = metadata.stampRead();

    await history.load(
      request.isCurrent,
      async current => {
        await this.preflight(key, current);
        const { conversations } = await request.read(api => api.getChatConversations({ dataSourceId }), current);
        const rows = conversations.map(toConversation).filter(row => conversationHistoryKey(row.dataSourceId) === identity);

        if (new Set(rows.map(row => row.id)).size !== rows.length) {
          throw new Error('The loaded history does not match the requested conversation scope');
        }

        return rows;
      },
      rows => metadata.publishHistory(rows, started),
    );
  }

  async createConversation(
    connectionKey: IConnectionInfoParams | null,
    generatorId?: EAIConversationPromptGeneratorId,
    config: AIChatConversationConfig = {},
    canDispatch: () => boolean = () => true,
  ): Promise<AIChatConversationInfo> {
    const { metadata, request } = this.requireOwner();
    const dataSourceId = connectionKey ? { projectId: connectionKey.projectId, connectionId: connectionKey.connectionId } : undefined;
    const history = conversationHistoryKey(dataSourceId);
    const key = ChatConversationConnectionKey(dataSourceId);

    if (metadata.pendingCreations.has(history) || metadata.unconfirmedCreations.has(history)) {
      throw new Error('The outcome of a conversation creation is still pending or unconfirmed');
    }

    metadata.pendingCreations.add(history);

    try {
      const current = () => request.isCurrent() && canDispatch() && request.isCurrent();
      await this.preflight(key, current);
      const conversation = await request.write(
        api =>
          api
            .createChatConversation({ config: { ...config, dataSourceId, promptGeneratorId: generatorId } })
            .pipe(
              Effect.flatMap(({ conversation }) =>
                conversation.id && conversationHistoryKey(conversation.dataSourceId ?? undefined) === history
                  ? Effect.succeed(conversation)
                  : Effect.fail(new Error('The created conversation does not match the requested scope')),
              ),
            ),
        current,
      );

      return request.publish(toConversation(conversation), value => runInAction(() => metadata.publishCreate(value, history)));
    } catch (cause) {
      if (request.isCurrent() && cause instanceof UnconfirmedConversationWrite) {
        metadata.unconfirmedCreations.add(history);
        runInAction(() => metadata.history(history).invalidate());
      }

      throw cause;
    } finally {
      metadata.pendingCreations.delete(history);
    }
  }

  async deleteConversation(conversationId: string): Promise<void> {
    const { metadata, request } = this.requireOwner();
    const current = () => request.isCurrent() && !metadata.row(conversationId).deleted;
    await this.preflight(conversationId, current);
    const { result } = await request
      .write(api => api.deleteChatConversation({ conversationId }), current)
      .catch(cause => {
        if (request.isCurrent() && cause instanceof UnconfirmedConversationWrite) {
          const row = metadata.row(conversationId).snapshot.value;
          runInAction(() => {
            if (row) {
              metadata.history(conversationHistoryKey(row.dataSourceId)).invalidate();
            } else {
              for (const history of metadata.histories.values()) {
                history.invalidate();
              }
            }

            this.markOutdated(conversationId);
          });
        }

        throw cause;
      });

    if (!result) {
      throw new Error('The server did not acknowledge deleting the conversation');
    }

    request.publish(result, acknowledgement => {
      runInAction(() => {
        if (!metadata.row(conversationId).deleted) {
          metadata.publishDelete(conversationId);
          this.onItemDelete.execute(conversationId);
        }
      });

      return acknowledgement;
    });
  }

  async updateConversation(conversationId: string, config: AIChatConversationConfig, canDispatch?: () => boolean): Promise<AIChatConversationInfo> {
    const { metadata, request } = this.requireOwner();
    const row = metadata.row(conversationId);
    const conversation = await request
      .write(
        api =>
          api
            .updateChatConversation({ conversationId, config })
            .pipe(
              Effect.flatMap(({ conversation }) =>
                conversation.id === conversationId
                  ? Effect.succeed(conversation)
                  : Effect.fail(new Error('The updated conversation does not match the request')),
              ),
            ),
        () => !row.deleted && (!canDispatch || canDispatch()) && request.isCurrent(),
      )
      .catch(cause => this.invalidateUnconfirmed(conversationId, request, cause));

    const acknowledged = toUpdatedConversation(conversation);

    return request.publish<AIChatConversationInfo>(acknowledged, value => {
      if (row.deleted) {
        return value;
      }

      const dispatchable = !canDispatch || canDispatch();

      if (!request.isCurrent()) {
        return value;
      }

      if (!dispatchable) {
        this.markOutdated(conversationId);
        return value;
      }

      return runInAction(() => metadata.publishUpdate(value));
    });
  }

  publishUpdate(conversation: AIChatConversationInfo): AIChatConversationInfo {
    const { metadata } = this.requireOwner();
    return runInAction(() => metadata.publishUpdate(conversation));
  }

  publishActivity(id: string, activity: Partial<Pick<AIChatConversationInfo, 'caption' | 'time' | 'waitingForResponse'>>): void {
    this.metadata?.publishActivity(id, activity);
  }

  async cancelConversation(conversationId: string): Promise<boolean> {
    const { request } = this.requireOwner();
    const { result } = await request
      .write(api => api.cancelConversation({ conversationId }))
      .catch(cause => this.invalidateUnconfirmed(conversationId, request, cause));

    return result;
  }

  markOutdated(key: ResourceKey<string> = CachedMapAllKey): void {
    const metadata = this.metadata;

    if (!metadata) {
      return;
    }

    runInAction(() => {
      if (isResourceAlias(key)) {
        for (const id of metadata.exact.keys()) {
          metadata.invalidateExact(id);
        }

        for (const history of metadata.histories.values()) {
          history.invalidate();
        }
      } else {
        ResourceKeyUtils.forEach(key, id => metadata.invalidateExact(id));
      }

      this.onDataOutdated.execute(isResourceAlias(key) ? resourceKeyList([...metadata.exact.keys()]) : key);
    });
  }

  private async preflight(key: string | HistoryKey, current: () => boolean): Promise<void> {
    if (!current()) {
      throw new ConversationReadSuperseded();
    }

    const context = await this.beforeLoad.execute(key);

    if (!current() || ExecutorInterrupter.isInterrupted(context)) {
      throw new ConversationReadSuperseded();
    }
  }

  private capture() {
    const application = this.disposed ? undefined : this.runtime.applicationIfInitialized;
    const session = application?.current;
    const generation = this.generation.get();
    const metadata = session?.active ? session.registry.get(conversationMetadata).store : undefined;
    const request = captureConversationTransport(
      session,
      () =>
        !this.disposed &&
        this.runtime.applicationIfInitialized === application &&
        application?.current === session &&
        generation === this.generation.get(),
    );

    return { metadata, request };
  }

  private requireOwner() {
    const captured = this.capture();
    captured.request.assertCurrent();

    return { metadata: captured.metadata!, request: captured.request };
  }

  private invalidateUnconfirmed(conversationId: string, request: ReturnType<typeof captureConversationTransport>, cause: unknown): never {
    if (request.isCurrent() && cause instanceof UnconfirmedConversationWrite) {
      this.markOutdated(conversationId);
    }

    throw cause;
  }

  private releaseSessionObservation(): void {
    const unsubscribe = this.unsubscribeSession;
    this.unsubscribeSession = undefined;
    unsubscribe?.();
  }
}

export function compareConversations(a: AIChatConversationInfo, b: AIChatConversationInfo): number {
  return new Date(b.time).getTime() - new Date(a.time).getTime();
}
