/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Semaphore } from 'effect';

export class ConnectionWorkLane {
  private readonly permit = Semaphore.makeUnsafe(1);
  private readonly pending = new Set<Promise<unknown>>();
  private running = false;

  get executing(): boolean {
    return this.running;
  }

  async wait(): Promise<void> {
    await Promise.allSettled(this.pending);
  }

  run<A>(work: () => Promise<A>, after: () => void): Promise<A> {
    const result = Effect.runPromise(
      this.permit.withPermit(
        Effect.tryPromise({
          try: async () => {
            this.running = true;

            try {
              return await work();
            } finally {
              this.running = false;
              after();
            }
          },
          catch: cause => cause,
        }),
      ),
    );

    this.pending.add(result);

    return result.finally(() => this.pending.delete(result));
  }
}
