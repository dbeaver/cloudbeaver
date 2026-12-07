/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionExecutionContext, ITransactionLogRead } from '@cloudbeaver/core-connections';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { TransactionLogInfoItem } from '@cloudbeaver/core-sdk';
import { Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useEffect, useMemo, useSyncExternalStore } from 'react';

type Snapshot = {
  readonly result: AsyncResult.AsyncResult<TransactionLogInfoItem[], unknown>;
  readonly pending?: Promise<void>;
};

const empty: Snapshot = { result: AsyncResult.initial() };
const emptyRows: TransactionLogInfoItem[] = [];
const readEmpty = () => empty;
const subscribeEmpty = () => () => {};

export function useTransactionLog(transaction: ConnectionExecutionContext): TransactionLogInfoItem[] {
  const session = useEffectSession();
  const owner = useMemo(() => {
    const read = transaction.captureTransactionLogRead(session ?? undefined);

    return read ? createDialogLog(read) : undefined;
  }, [session, transaction]);

  const snapshot = useSyncExternalStore(owner?.subscribe ?? subscribeEmpty, owner?.getSnapshot ?? readEmpty, readEmpty);

  useEffect(() => owner?.load(), [owner]);

  if (snapshot.pending) {
    throw snapshot.pending;
  }

  return snapshot.result._tag === 'Success' ? snapshot.result.value : emptyRows;
}

function createDialogLog(read: ITransactionLogRead) {
  const { registry } = read.session;
  const state = Atom.make(empty);

  return {
    getSnapshot: () => (read.isCurrent() ? registry.get(state) : empty),
    subscribe(listener: () => void) {
      const stop = registry.subscribe(state, listener);
      const stopRead = read.subscribe(listener);

      return () => {
        stopRead();
        stop();
      };
    },
    load() {
      if (!read.isCurrent()) {
        return;
      }

      const controller = new AbortController();
      const current = () => !controller.signal.aborted && read.isCurrent();
      const stop = read.subscribe(() => {
        if (!read.isCurrent()) {
          controller.abort();
        }
      });

      const request = Effect.yieldNow.pipe(Effect.andThen(read.read(current)));
      const pending = Effect.runPromiseExit(request, { signal: controller.signal }).then(exit => {
        if (current()) {
          registry.set(state, { result: AsyncResult.fromExit(exit) });
        }
      });

      registry.set(state, { result: AsyncResult.initial(true), pending });

      return () => {
        controller.abort();
        stop();

        if (read.session.active) {
          registry.set(state, empty);
        }
      };
    },
  };
}
