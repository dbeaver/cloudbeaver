/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Atom } from 'effect/reactivity';
import { Effect } from 'effect';

export class ConnectionReadSuperseded extends Error {}

export const connectionReadContinuity = Atom.make({ interrupted: false }).pipe(Atom.keepAlive);
export const connectionReadSignal = Atom.make<AbortController | null>(null).pipe(Atom.keepAlive);

export function captureSessionReadFence(session: EffectSession): IConnectionReadFence {
  const controller = session.active ? session.registry.get(connectionReadSignal) : null;
  return captureConnectionReadFence(
    controller?.signal ?? AbortSignal.abort(),
    () => session.active && session.registry.get(connectionReadSignal) === controller,
  );
}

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
  readonly interrupted: Effect.Effect<never, ConnectionReadInterrupted>;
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

  const interrupted = Effect.callback<never, ConnectionReadInterrupted>(resume => {
    const reject = () => resume(Effect.fail(new ConnectionReadInterrupted()));

    if (!current()) {
      reject();
      return;
    }

    signal.addEventListener('abort', reject, { once: true });

    return Effect.sync(() => signal.removeEventListener('abort', reject));
  });

  return { current, enter, run, interrupted };
}
