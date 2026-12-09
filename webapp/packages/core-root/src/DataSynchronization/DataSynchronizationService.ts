/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { makeObservable, observable } from 'mobx';

import { type ISyncExecutor, SyncExecutor } from '@cloudbeaver/core-executor';

import type { ISynchronizationMessage, ISynchronizationMessageResolveCallback } from './ISynchronizationMessage.js';
import { SynchronizationMessage } from './SynchronizationMessage.js';

export class DataSynchronizationService {
  readonly queue: Map<string, ISynchronizationMessage>;
  readonly onSynchronizationRequest: ISyncExecutor;

  constructor() {
    this.onSynchronizationRequest = new SyncExecutor();
    this.queue = new Map();

    makeObservable(this, {
      queue: observable.shallow,
    });
  }

  requestSynchronization(label: string, message: string, onResolve?: ISynchronizationMessageResolveCallback): ISynchronizationMessage {
    const synchronizationMessage = new SynchronizationMessage(label, message);

    if (onResolve) {
      synchronizationMessage.then(onResolve);
    }

    this.queue.set(synchronizationMessage.id, synchronizationMessage);

    if (this.onSynchronizationRequest.handlers.length === 0) {
      this.resolve(synchronizationMessage.id, true);
      console.warn('DataSynchronizationService: request resolved automatically');
    } else {
      this.onSynchronizationRequest.execute();
    }

    return synchronizationMessage;
  }

  resolve(id: string, state: boolean): void {
    const synchronizationMessage = this.queue.get(id);

    if (synchronizationMessage) {
      this.queue.delete(id);
      synchronizationMessage.resolve(state);
    }
  }

  resolveAll(state: boolean): void {
    const messages = Array.from(this.queue.values());

    for (const message of messages) {
      this.queue.delete(message.id);
      message.resolve(state);
    }
  }
}

export class DataSynchronization extends Context.Service<
  DataSynchronization,
  {
    readonly legacy: DataSynchronizationService;
    readonly request: (label: string, message: string) => Effect.Effect<ISynchronizationMessage>;
  }
>()('@cloudbeaver/core-root/DataSynchronization') {
  static readonly layer = Layer.effect(
    DataSynchronization,
    Effect.acquireRelease(
      Effect.sync(() => {
        const legacy = new DataSynchronizationService();

        return DataSynchronization.of({
          legacy,
          request: (label, message) => Effect.sync(() => legacy.requestSynchronization(label, message)),
        });
      }),
      ({ legacy }) => Effect.sync(() => legacy.resolveAll(false)),
    ),
  );
}
