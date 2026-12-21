/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Cause, Effect, Exit, Fiber } from 'effect';
import { Atom } from 'effect/reactivity';
import { createAtom } from 'mobx';

export type MetadataReceipt<A> = {
  readonly value: A;
  readonly isCurrent: () => boolean;
};

type QueryState<A> = { receipt?: MetadataReceipt<A>; pending?: boolean; error?: Error };

/** Session-owned payload, with a passive MobX observation for the legacy loader interfaces. */
export class AiMetadataQuery<A> {
  private readonly state = Atom.make<QueryState<A>>({}).pipe(Atom.keepAlive);
  private readonly observe;
  private flight?: Fiber.Fiber<MetadataReceipt<A>, unknown>;
  private revision = 0;

  constructor(
    private readonly session: EffectSession,
    name: string,
  ) {
    let unsubscribe: (() => void) | undefined;
    this.observe = createAtom(
      name,
      () => {
        if (session.active) {
          unsubscribe = session.registry.subscribe(this.state, () => this.observe.reportChanged());
        }
      },
      () => {
        unsubscribe?.();
        unsubscribe = undefined;
      },
    );
  }

  get snapshot(): QueryState<A> {
    this.observe.reportObserved();
    return this.session.active ? this.session.registry.get(this.state) : {};
  }

  get current(): MetadataReceipt<A> | undefined {
    const receipt = this.snapshot.receipt;
    return receipt?.isCurrent() ? receipt : undefined;
  }

  load(read: Effect.Effect<MetadataReceipt<A>, unknown>, force: boolean, ownsRead: () => boolean): Promise<MetadataReceipt<A>> {
    const { session } = this;
    const revision = this.revision;
    const current = () => session.active && this.revision === revision;

    return Effect.runPromise(
      session.activate(
        Effect.gen({ self: this }, function* shareMetadata() {
          if (!current() || !ownsRead()) {
            return yield* Effect.fail(new Error('The AI metadata read was superseded'));
          }

          const previous = this.current;

          if (!this.flight && previous && !force) {
            return previous;
          }

          if (!this.flight) {
            const fetch = read.pipe(
              Effect.flatMap(receipt =>
                current() && ownsRead() && receipt.isCurrent()
                  ? Effect.succeed(receipt)
                  : Effect.fail(new Error('The AI metadata read was superseded')),
              ),
              Effect.onExit(exit =>
                Effect.sync(() => {
                  if (!current()) {
                    return;
                  }

                  this.flight = undefined;

                  if (Exit.isSuccess(exit)) {
                    this.accept(exit.value);
                  } else {
                    const cause = Cause.squash(exit.cause);
                    session.registry.set(
                      this.state,
                      ownsRead() && !Cause.hasInterruptsOnly(exit.cause) ? { error: cause instanceof Error ? cause : new Error(String(cause)) } : {},
                    );
                  }
                }),
              ),
            );

            this.flight = yield* Effect.forkScoped(fetch, { startImmediately: false });
            session.registry.set(this.state, { receipt: previous, pending: true });
          }

          const flight = this.flight;

          if (!flight) {
            return yield* Effect.fail(new Error('The AI metadata read was superseded'));
          }

          const result = yield* Fiber.join(flight);

          if (!current() || !ownsRead() || !result.isCurrent()) {
            return yield* Effect.fail(new Error('The AI metadata read was superseded'));
          }

          return result;
        }),
      ),
    );
  }

  accept(receipt: MetadataReceipt<A>): void {
    if (this.session.active) {
      this.session.registry.set(this.state, { receipt });
    }
  }

  invalidate(): void {
    this.revision++;
    const flight = this.flight;
    this.flight = undefined;

    if (flight) {
      Effect.runFork(Fiber.interrupt(flight));
    }

    if (this.session.active) {
      this.session.registry.set(this.state, {});
    }
  }
}
