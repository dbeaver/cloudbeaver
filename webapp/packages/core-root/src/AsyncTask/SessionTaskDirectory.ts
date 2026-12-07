/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { WsAsyncTaskInfo } from '@cloudbeaver/core-sdk';

import type { EffectSession } from '../Effect/lifecycle/EffectSession.js';
import type { Unsubscribe } from '../ServerEventEmitter/IServerEventEmitter.js';
import { ServerEventId } from '../SessionEventSource.js';
import type { AsyncTask } from './AsyncTask.js';
import type { IBaseAsyncTaskEvent } from './AsyncTaskInfoService.js';

interface AcknowledgementWindow {
  readonly start: number;
  readonly attachment?: string;
}

interface BufferedEvent {
  readonly sequence: number;
  readonly event: IBaseAsyncTaskEvent;
}

interface AcknowledgementHistory {
  readonly confirmations: BufferedEvent[];
  terminal?: BufferedEvent;
  progress?: BufferedEvent;
}

export class SessionTaskDirectory {
  private readonly tasks = new Map<string, { task: AsyncTask; release: Unsubscribe; lifetime: AbortController; attachment?: string }>();
  private readonly aliases = new Map<string, AsyncTask>();
  private readonly attachments = new Map<string, AsyncTask>();
  private readonly pending = new Map<AsyncTask, AcknowledgementWindow>();
  private readonly histories = new Map<string, AcknowledgementHistory>();
  private sequence = 0;
  private releaseTopic?: Unsubscribe;
  private unsubscribe?: Unsubscribe;
  private closed = false;

  constructor(readonly session: EffectSession) {}

  get active(): boolean {
    return !this.closed && this.session.active;
  }

  add(task: AsyncTask, release: Unsubscribe, attachment?: string): void {
    if (!this.active) {
      release();
      throw new Error('The async task session is no longer active');
    }

    this.tasks.set(task.id, { task, release, lifetime: new AbortController(), attachment });

    if (attachment !== undefined) {
      this.attachments.set(attachment, task);
    }
  }

  listen(subscribe: () => Unsubscribe, acquireDemand: () => Unsubscribe): void {
    if (!this.active || this.unsubscribe) {
      return;
    }

    this.unsubscribe = subscribe();
    this.releaseTopic = acquireDemand();
  }

  get(id: string): AsyncTask | undefined {
    return this.active ? (this.tasks.get(id)?.task ?? this.aliases.get(id)) : undefined;
  }

  byServerId(id: string): AsyncTask | undefined {
    return this.active ? this.aliases.get(id) : undefined;
  }

  signal(task: AsyncTask): AbortSignal | undefined {
    return this.active ? this.tasks.get(task.id)?.lifetime.signal : undefined;
  }

  findAttachment(id: string): AsyncTask | undefined {
    return this.active ? (this.aliases.get(id) ?? this.attachments.get(id)) : undefined;
  }

  acknowledge(id: string, task: AsyncTask): readonly IBaseAsyncTaskEvent[] {
    if (!this.active || this.tasks.get(task.id)?.task !== task) {
      return [];
    }

    const existing = this.aliases.get(id);

    if (existing && existing !== task) {
      this.endAcknowledgement(task);
      throw new Error('The server task ID is already acknowledged by another task in this session');
    }

    const window = this.pending.get(task);
    const history = this.histories.get(id);
    const events = window && history && (window.attachment === undefined || window.attachment === id) ? this.replay(history, window.start) : [];
    this.aliases.set(id, task);
    this.histories.delete(id);
    this.endAcknowledgement(task);

    return events;
  }

  beginAcknowledgement(task: AsyncTask): void {
    const entry = this.tasks.get(task.id);

    if (this.active && entry?.task === task && !this.pending.has(task)) {
      this.pending.set(task, { start: this.sequence, attachment: entry.attachment });
    }
  }

  endAcknowledgement(task: AsyncTask): void {
    const window = this.pending.get(task);

    if (!window) {
      return;
    }

    this.pending.delete(task);

    if (this.pending.size === 0) {
      this.histories.clear();
    } else if (window.attachment === undefined) {
      const { wildcard, exact } = this.earliestWindows();

      for (const [id, history] of this.histories) {
        this.pruneHistory(id, history, Math.min(wildcard, exact.get(id) ?? Infinity));
      }
    } else {
      const id = window.attachment;
      const history = this.histories.get(id);

      if (history) {
        const next = this.firstWindow(id);
        this.pruneHistory(id, history, next?.start ?? Infinity);
      }
    }
  }

  buffer(event: IBaseAsyncTaskEvent): void {
    const id = event.taskId;

    if (!this.active || this.aliases.has(id) || !this.firstWindow(id)) {
      return;
    }

    const history: AcknowledgementHistory = this.histories.get(id) ?? { confirmations: [] };
    const buffered = { sequence: this.sequence++, event };

    if (event.id !== ServerEventId.CbSessionTaskInfoUpdated) {
      history.confirmations.push(buffered);
    } else if ((event as WsAsyncTaskInfo).running === false) {
      history.terminal = buffered;
      history.progress = undefined;
    } else {
      history.progress = buffered;
    }

    this.histories.set(id, history);
  }

  private firstWindow(id: string): AcknowledgementWindow | undefined {
    for (const window of this.pending.values()) {
      if (window.attachment === undefined || window.attachment === id) {
        return window;
      }
    }

    return undefined;
  }

  private earliestWindows(): { wildcard: number; exact: Map<string, number> } {
    let wildcard = Infinity;
    const exact = new Map<string, number>();

    for (const { start, attachment } of this.pending.values()) {
      if (attachment === undefined) {
        wildcard = start;
        break;
      }

      if (!exact.has(attachment)) {
        exact.set(attachment, start);
      }
    }

    return { wildcard, exact };
  }

  private pruneHistory(id: string, history: AcknowledgementHistory, start: number): void {
    if (start === Infinity) {
      this.histories.delete(id);
      return;
    }

    const first = history.confirmations.findIndex(event => event.sequence >= start);

    if (first === -1) {
      history.confirmations.length = 0;
    } else if (first > 0) {
      history.confirmations.splice(0, first);
    }

    if (history.terminal && history.terminal.sequence < start) {
      history.terminal = undefined;
    }

    if (history.progress && history.progress.sequence < start) {
      history.progress = undefined;
    }

    if (!history.confirmations.length && !history.terminal && !history.progress) {
      this.histories.delete(id);
    }
  }

  private replay(history: AcknowledgementHistory, start: number): IBaseAsyncTaskEvent[] {
    let progress = history.terminal && history.terminal.sequence >= start ? history.terminal : history.progress;

    if (progress && progress.sequence < start) {
      progress = undefined;
    }

    const events: IBaseAsyncTaskEvent[] = [];

    for (const { sequence, event } of history.confirmations) {
      if (sequence < start) {
        continue;
      }

      if (progress && progress.sequence < sequence) {
        events.push(progress.event);
        progress = undefined;
      }

      events.push(event);
    }

    if (progress) {
      events.push(progress.event);
    }

    return events;
  }

  remove(task: AsyncTask): void {
    const entry = this.tasks.get(task.id);
    entry?.release();
    this.tasks.delete(task.id);
    this.endAcknowledgement(task);
    entry?.lifetime.abort();

    if (entry?.attachment !== undefined) {
      this.attachments.delete(entry.attachment);
    }

    const id = task.info?.id;

    if (id !== undefined && this.aliases.get(id) === task) {
      this.aliases.delete(id);
    }

    if (this.tasks.size === 0) {
      this.stopListening();
    }
  }

  close(): void {
    this.closed = true;
    this.stopListening();

    for (const { release, lifetime } of this.tasks.values()) {
      lifetime.abort();
      release();
    }

    this.tasks.clear();
    this.aliases.clear();
    this.attachments.clear();
  }

  private stopListening(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.releaseTopic?.();
    this.releaseTopic = undefined;
    this.pending.clear();
    this.histories.clear();
  }
}
