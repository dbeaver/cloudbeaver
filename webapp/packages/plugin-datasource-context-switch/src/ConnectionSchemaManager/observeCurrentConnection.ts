/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  type ConnectionInfoResource,
  type ExecutionContextSubscription,
  type IConnectionInfoParams,
  isConnectionInfoParamEqual,
} from '@cloudbeaver/core-connections';

type Subscribe = (listener: () => void) => () => void;

export function observeCurrentConnection(
  readKey: () => IConnectionInfoParams | null | undefined,
  connections: Pick<ConnectionInfoResource, 'subscribeConnectionRow'>,
  subscribeTabConnection: Subscribe,
  subscribeExecution: ExecutionContextSubscription,
  subscribePending: Subscribe,
): ExecutionContextSubscription {
  const sameKey = (left: IConnectionInfoParams | undefined, right: IConnectionInfoParams | undefined) =>
    left && right ? isConnectionInfoParamEqual(left, right) : left === right;

  return (session, listener) => {
    if (!session.active) {
      return () => {};
    }

    let active = true;
    let observedKey: IConnectionInfoParams | undefined;
    let releaseRow: (() => void) | undefined;
    const watchRow = () => {
      const key = readKey() ?? undefined;

      if (!sameKey(key, observedKey)) {
        releaseRow?.();
        const captured = key && { ...key };
        observedKey = captured;
        releaseRow =
          captured &&
          connections.subscribeConnectionRow(session, captured, () => {
            if (active && observedKey === captured && sameKey(captured, readKey() ?? undefined)) {
              listener();
            }
          });
      }
    };

    watchRow();
    const refresh = () => {
      if (active && session.active) {
        watchRow();
        listener();
      }
    };

    const releaseTab = subscribeTabConnection(refresh);
    const releaseExecution = subscribeExecution(session, refresh);
    const releasePending = subscribePending(refresh);
    const release = () => {
      if (active) {
        active = false;
        releaseRow?.();
        releasePending();
        releaseExecution();
        releaseTab();
      }
    };

    const releaseRetirement = session.subscribeRetirement(() => {
      release();
      listener();
    });

    return () => {
      releaseRetirement();
      release();
    };
  };
}
