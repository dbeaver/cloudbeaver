/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Atom } from 'effect/reactivity';

export const connectionReadContinuity = Atom.make({ interrupted: false }).pipe(Atom.keepAlive);

export class ConnectionReadInterrupted extends Error {
  constructor() {
    super('The connection read crossed an event continuity gap');
  }
}

export class ConnectionReadAwaitingConsent extends Error {
  constructor() {
    super('The connection read is blocked by a synchronization decision');
  }
}

export function isConnectionReadBlocked(cause: unknown): boolean {
  return cause instanceof ConnectionReadInterrupted || cause instanceof ConnectionReadAwaitingConsent;
}

export interface IConnectionReadFence {
  readonly current: () => boolean;
  readonly enter: () => void;
  readonly run: <A>(read: () => Promise<A>) => Promise<A>;
}

export function captureConnectionReadFence(signal: AbortSignal, admitted: () => boolean): IConnectionReadFence {
  const current = () => !signal.aborted && admitted();
  const enter = () => {
    if (!current()) {
      throw new ConnectionReadInterrupted();
    }
  };

  async function run<A>(read: () => Promise<A>): Promise<A> {
    enter();
    const { promise: gap, reject } = Promise.withResolvers<never>();
    const rejectGap = () => reject(new ConnectionReadInterrupted());
    signal.addEventListener('abort', rejectGap, { once: true });

    try {
      const result = await Promise.race([
        gap,
        Promise.resolve().then(() => {
          enter();
          return read();
        }),
      ]);

      enter();

      return result;
    } catch (error) {
      enter();
      throw error;
    } finally {
      signal.removeEventListener('abort', rejectGap);
    }
  }

  return { current, enter, run };
}
