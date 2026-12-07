/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';

import type { AIChatConversationInfo } from './AIChatConversationsResource.js';

export class ConversationReadSuperseded extends Error {
  constructor() {
    super('The conversation read is no longer current');
  }
}

type Snapshot<T> = { value?: T; fresh?: boolean; failure?: unknown; revision: number };
type Commit = <T>(apply: () => T) => T;

export class ConversationRead<T> {
  private state: Snapshot<T> = { revision: 0 };
  private flight?: Promise<T>;

  constructor(private readonly commit: Commit) {}

  get snapshot(): Snapshot<T> {
    return this.state;
  }

  load<R>(ownsRead: () => boolean, read: (current: () => boolean) => Promise<R>, publish: (value: R) => T): Promise<T> {
    if (!ownsRead()) {
      return Promise.reject(new ConversationReadSuperseded());
    }

    if (this.flight) {
      return this.flight;
    }

    const previous = this.snapshot;

    if (previous.fresh) {
      return Promise.resolve(previous.value!);
    }

    const current = () => ownsRead() && this.flight === flight;
    const flight = Promise.resolve()
      .then(() => read(current))
      .then(value => {
        if (!current()) {
          throw new ConversationReadSuperseded();
        }

        return this.commit(() => {
          const published = publish(value);
          this.state = { value: published, fresh: true, revision: previous.revision };

          return published;
        });
      })
      .catch(cause => {
        if (!current()) {
          throw new ConversationReadSuperseded();
        }

        this.replace({ value: this.snapshot.value, failure: cause, revision: previous.revision });
        throw cause;
      })
      .finally(() => {
        if (this.flight === flight) {
          this.flight = undefined;
        }
      });

    this.flight = flight;
    this.replace({ value: previous.value, revision: previous.revision });

    return flight;
  }

  seed(value: T): void {
    this.replace({ ...this.snapshot, value, fresh: undefined });
  }

  accept(value: T): void {
    this.flight = undefined;
    this.replace({ value, fresh: true, revision: this.snapshot.revision });
  }

  invalidate(value: T | undefined = this.snapshot.value): void {
    this.flight = undefined;
    this.replace({ value, revision: this.snapshot.revision + 1 });
  }

  remove(): void {
    this.flight = undefined;
    this.replace({ revision: this.snapshot.revision + 1 });
  }

  private replace(snapshot: Snapshot<T>): void {
    this.commit(() => {
      this.state = snapshot;
    });
  }
}

class ExactConversation extends ConversationRead<AIChatConversationInfo> {
  stamp = 0;
  deleted = false;
}

export class ConversationMetadata {
  readonly exact = new Map<string, ExactConversation>();
  readonly histories = new Map<string, ConversationRead<readonly string[]>>();
  readonly pendingCreations = new Set<string>();
  readonly unconfirmedCreations = new Set<string>();
  private stamp = 0;

  constructor(
    private readonly commit: Commit,
    private readonly retainRow: (row: AIChatConversationInfo) => AIChatConversationInfo,
  ) {}

  row(id: string): ExactConversation {
    let row = this.exact.get(id);

    if (!row) {
      row = new ExactConversation(this.commit);
      this.exact.set(id, row);
    }

    return row;
  }

  history(key: string): ConversationRead<readonly string[]> {
    let history = this.histories.get(key);

    if (!history) {
      history = new ConversationRead(this.commit);
      this.histories.set(key, history);
    }

    return history;
  }

  stampRead(): number {
    return ++this.stamp;
  }

  publishExact(conversation: AIChatConversationInfo): AIChatConversationInfo {
    this.row(conversation.id).stamp = ++this.stamp;
    return this.retainRow(conversation);
  }

  publishHistory(conversations: readonly AIChatConversationInfo[], started: number): readonly string[] {
    const ids: string[] = [];

    for (const conversation of conversations) {
      const row = this.row(conversation.id);

      if (!row.deleted) {
        ids.push(conversation.id);

        if (row.stamp <= started) {
          row.stamp = started;
          row.seed(this.retainRow(conversation));
        }
      }
    }

    return ids;
  }

  publishCreate(conversation: AIChatConversationInfo, key: string): AIChatConversationInfo {
    const row = this.row(conversation.id);

    if (row.deleted) {
      throw new Error('The created conversation has already been deleted');
    }

    const published = this.publishExact(conversation);
    row.accept(published);
    const history = this.history(key);
    const ids = history.snapshot.value ?? [];
    history.invalidate(ids.includes(conversation.id) ? ids : [...ids, conversation.id]);

    return published;
  }

  publishUpdate(conversation: AIChatConversationInfo): AIChatConversationInfo {
    const row = this.row(conversation.id);

    if (row.deleted) {
      throw new Error('The updated conversation has already been deleted');
    }

    const published = this.publishExact(conversation);
    row.accept(published);

    return published;
  }

  publishActivity(id: string, activity: Partial<Pick<AIChatConversationInfo, 'caption' | 'time' | 'waitingForResponse'>>): void {
    const row = this.exact.get(id);
    const value = row?.snapshot.value;

    if (row && value && !row.deleted) {
      this.commit(() => {
        row.stamp = ++this.stamp;
        Object.assign(value, activity);
      });
    }
  }

  publishDelete(id: string): void {
    const row = this.row(id);
    const previous = row.snapshot.value;
    row.stamp = ++this.stamp;
    row.deleted = true;
    row.remove();

    for (const [key, history] of this.histories) {
      const ids = history.snapshot.value;

      if (!previous || key === conversationHistoryKey(previous.dataSourceId) || ids?.includes(id)) {
        history.invalidate(ids?.filter(member => member !== id));
      }
    }
  }

  invalidateExact(id: string): void {
    const row = this.row(id);
    const value = row.snapshot.value;
    row.stamp = ++this.stamp;
    row.invalidate(value && this.retainRow({ ...value }));
  }
}

export function conversationHistoryKey(connectionKey?: IConnectionInfoParams): string {
  return connectionKey ? JSON.stringify([connectionKey.projectId, connectionKey.connectionId]) : '';
}
