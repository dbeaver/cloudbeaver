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
  private running = false;

  get executing(): boolean {
    return this.running;
  }

  schedule<A, E>(work: Effect.Effect<A, E>, after: () => void): Effect.Effect<A, E> {
    return this.permit.withPermit(
      Effect.acquireUseRelease(
        Effect.sync(() => {
          this.running = true;
        }),
        () => work,
        () =>
          Effect.sync(() => {
            this.running = false;
            after();
          }),
      ),
    );
  }
}
