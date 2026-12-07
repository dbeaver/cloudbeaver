/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { AiMessage } from '@cloudbeaver/core-sdk';

import { ConversationReadSuperseded } from '../AIChatConversation/conversationMetadata.js';

type HistorySnapshot = {
  members?: readonly string[];
  fresh: boolean;
  revision: number;
  failure?: unknown;
};

export class MessageHistory {
  private readonly rows = new Map<string, { message: AiMessage; stamp: number; streaming: boolean }>();
  private readonly liveIds = new Set<string>();
  private readonly consumers = new Set<() => boolean>();
  private readonly ingress = new Set<() => void>();
  private history: HistorySnapshot = { revision: 0, fresh: false };
  private sends = false;
  private clearEpoch = 0;
  private flight?: Promise<AiMessage[]>;
  private lane = Promise.resolve();
  private stamp = 0;
  deletionNeedsReadback = false;

  constructor(
    private readonly observe: () => void,
    private readonly commit: <T>(apply: () => T) => T,
    private readonly retainRow: (message: AiMessage) => AiMessage,
  ) {}

  get epoch(): number {
    this.observe();

    return this.clearEpoch;
  }

  get snapshot(): HistorySnapshot {
    this.observe();

    return this.history;
  }

  get sendBlocked(): boolean {
    this.observe();

    return this.sends;
  }

  get messages(): AiMessage[] {
    const ids = new Set(this.snapshot.members);

    for (const id of this.liveIds) {
      ids.add(id);
    }

    return Array.from(ids, id => this.rows.get(id)!.message);
  }

  get hasIngress(): boolean {
    return this.ingress.size > 0;
  }

  getMessage(id: string): AiMessage | undefined {
    this.observe();

    return this.rows.get(id)?.message;
  }

  addLive(message: AiMessage, streaming: boolean): AiMessage {
    return this.commit(() => {
      const row = this.retainRow(message);
      this.rows.set(row.id, { message: row, stamp: ++this.stamp, streaming });
      this.liveIds.add(row.id);

      return row;
    });
  }

  reviseLive(message: AiMessage, streaming: boolean): void {
    const row = this.rows.get(message.id);

    if (row?.message === message) {
      row.stamp = ++this.stamp;
      row.streaming = streaming;
    }
  }

  enqueue<A>(operation: () => Promise<A>): Promise<A> {
    const result = this.lane.then(operation);

    this.lane = result.then(
      () => undefined,
      () => undefined,
    );

    return result;
  }

  retain(admitted: () => boolean): { current: () => boolean; release: () => void } {
    if (!this.hasDemand()) {
      this.flight = undefined;
    }

    const consumer = () => admitted();
    this.consumers.add(consumer);

    return {
      current: () => this.consumers.has(consumer) && consumer(),
      release: () => {
        if (this.consumers.delete(consumer) && !this.hasDemand()) {
          this.flight = undefined;
        }
      },
    };
  }

  retainIngress(acquire: () => () => void): () => void {
    const release = acquire();
    const dispose = () => {
      if (this.ingress.delete(dispose)) {
        release();

        if (!this.hasIngress) {
          this.reconcileListenerGap();
        }
      }
    };

    this.ingress.add(dispose);

    return dispose;
  }

  releaseIngress(): void {
    for (const release of this.ingress) {
      release();
    }
  }

  load(ownsHistory: () => boolean, read: (current: () => boolean) => Promise<AiMessage[]>): Promise<AiMessage[]> {
    if (!ownsHistory() || !this.hasDemand()) {
      return Promise.reject(new ConversationReadSuperseded());
    }

    if (this.flight) {
      return this.flight;
    }

    if (this.snapshot.fresh) {
      return Promise.resolve(this.messages);
    }

    const current = () => ownsHistory() && this.flight === flight && this.hasDemand();
    const flight = this.enqueue(async () => {
      try {
        if (!current()) {
          throw new ConversationReadSuperseded();
        }

        const started = this.stamp;

        const messages = await read(current);

        if (!current()) {
          throw new ConversationReadSuperseded();
        }

        return this.commit(() => {
          this.publishHistory(messages, started);

          return this.messages;
        });
      } catch (cause) {
        if (!current()) {
          throw new ConversationReadSuperseded();
        }

        this.commit(() => (this.history = { ...this.history, failure: cause }));
        throw cause;
      } finally {
        if (this.flight === flight) {
          this.flight = undefined;
        }
      }
    });

    this.flight = flight;

    return flight;
  }

  invalidate(): void {
    this.flight = undefined;
    this.commit(() => (this.history = { members: this.history.members, revision: this.history.revision + 1, fresh: false }));
  }

  requireDeletionReadback(acknowledgedSuffix?: readonly AiMessage[]): void {
    this.deletionNeedsReadback = true;

    for (const message of acknowledgedSuffix ?? []) {
      const row = this.rows.get(message.id);

      if (row?.message === message) {
        row.streaming = false;
      }
    }

    this.invalidate();
  }

  reconcileListenerGap(): void {
    let interrupted = false;

    for (const row of this.rows.values()) {
      if (row.streaming) {
        row.streaming = false;
        interrupted = true;
      }
    }

    if (interrupted) {
      this.invalidate();
    }
  }

  clear(): void {
    this.flight = undefined;
    this.consumers.clear();
    this.releaseIngress();
    this.commit(() => {
      this.rows.clear();
      this.liveIds.clear();
      this.history = { revision: this.history.revision + 1, fresh: false };
      this.clearEpoch++;
    });
  }

  blockSend(): void {
    this.commit(() => {
      this.sends = true;
      this.invalidate();
    });
  }

  private hasDemand(): boolean {
    for (const current of this.consumers) {
      if (current()) {
        return true;
      }
    }

    return false;
  }

  private publishHistory(messages: readonly AiMessage[], started: number): void {
    const members = new Set(messages.map(message => message.id));

    for (const [id, row] of this.rows) {
      if (row.stamp > started || row.streaming) {
        if (!members.has(id)) {
          this.liveIds.add(id);
        }
      } else if (!members.has(id)) {
        this.rows.delete(id);
        this.liveIds.delete(id);
      }
    }

    for (const message of messages) {
      const row = this.rows.get(message.id);

      if (!row || (!row.streaming && row.stamp <= started)) {
        this.rows.set(message.id, { message: this.retainRow(message), stamp: started, streaming: false });
      }

      this.liveIds.delete(message.id);
    }

    this.deletionNeedsReadback = false;

    this.history = { members: [...members], revision: this.history.revision, fresh: true };
  }
}
