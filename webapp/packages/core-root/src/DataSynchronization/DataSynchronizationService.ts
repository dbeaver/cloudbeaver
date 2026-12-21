/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AtomRef } from 'effect/reactivity';
import type { EffectSession } from '../Effect/lifecycle/EffectSession.js';

import { injectable } from '@cloudbeaver/core-di';
import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';

import type { ISynchronizationMessage, ISynchronizationMessageResolveCallback } from './ISynchronizationMessage.js';
import { SynchronizationMessage } from './SynchronizationMessage.js';

@injectable()
export class DataSynchronizationService {
  readonly onSynchronizationRequest: ISyncExecutor = new SyncExecutor();
  private readonly pending = AtomRef.make<readonly ISynchronizationMessage[]>([]);
  readonly getSnapshot = (): readonly ISynchronizationMessage[] => this.pending.value;
  readonly subscribe = (listener: () => void): (() => void) => this.pending.subscribe(listener);
  private detach?: () => void;
  private active?: EffectSession;
  private retired = false;

  constructor(private readonly session?: () => EffectSession | undefined) {}

  [Symbol.dispose](): void {
    this.retired = true;
    this.resolveAll(false);
  }

  requestSynchronization(label: string, message: string, onResolve?: ISynchronizationMessageResolveCallback): ISynchronizationMessage {
    const synchronizationMessage = new SynchronizationMessage(label, message);

    if (onResolve) {
      synchronizationMessage.then(onResolve);
    }

    const session = this.session?.();

    if (this.retired || (this.session && !session?.active)) {
      synchronizationMessage.resolve(false);
      return synchronizationMessage;
    }

    if (session && this.active !== session) {
      this.resolveAll(false);
      this.active = session;
      this.detach = session.subscribeRetirement(() => {
        if (this.active === session) {
          this.resolveAll(false);
        }
      });
    }

    this.pending.set([...this.pending.value, synchronizationMessage]);

    if (this.onSynchronizationRequest.handlers.length === 0) {
      this.resolve(synchronizationMessage.id, true);
      console.warn('DataSynchronizationService: request resolved automatically');
    } else {
      this.onSynchronizationRequest.execute();
    }

    return synchronizationMessage;
  }

  resolve(id: string, state: boolean): void {
    const message = this.pending.value.find(item => item.id === id);

    if (!message) {
      return;
    }

    const next = this.pending.value.filter(item => item !== message);

    if (!next.length) {
      this.release();
    }

    this.pending.set(next);
    message.resolve(state);
  }

  resolveAll(state: boolean): void {
    const messages = this.pending.value;
    this.release();

    if (messages.length) {
      this.pending.set([]);
    }

    for (const message of messages) {
      message.resolve(state);
    }
  }

  private release(): void {
    this.detach?.();
    this.detach = undefined;
    this.active = undefined;
  }
}
