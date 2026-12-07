/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Cause, Effect, Exit, Fiber, Scope, Semaphore } from 'effect';
import { Atom, AtomRegistry, AsyncResult } from 'effect/reactivity';

import { createScopedWork, type EffectSessionWork } from './createScopedWork.js';
import { EffectSession, type EffectSessionInitializer } from './EffectSession.js';

export class EffectApplication<E> {
  readonly session = Atom.make<AsyncResult.AsyncResult<EffectSession, unknown>>(AsyncResult.initial()).pipe(Atom.keepAlive);
  private active = true;
  private transitionRevision = 0;
  private currentSession: EffectSession | undefined;
  private latestRotation: Effect.Effect<void, E> = Effect.void;
  private readonly work: EffectSessionWork;

  private constructor(
    readonly registry: AtomRegistry.AtomRegistry,
    private readonly sessions: Scope.Scope,
    private readonly operations: Scope.Closeable,
    private readonly rotations: Scope.Closeable,
    private readonly transitions: Semaphore.Semaphore,
    private readonly initialize: EffectSessionInitializer<E>,
  ) {
    this.work = createScopedWork(operations, () => this.active);
  }

  static make<E>(initialize: EffectSessionInitializer<E>) {
    return Effect.gen(function* acquireEffectApplication() {
      const scope = yield* Effect.scope;
      const registry = AtomRegistry.make();
      yield* Effect.addFinalizer(() => Effect.sync(() => registry.dispose()));
      const sessions = yield* Scope.fork(scope, 'sequential');
      const operations = yield* Scope.fork(scope, 'sequential');
      const rotations = yield* Scope.fork(scope, 'sequential');
      const transitions = yield* Semaphore.make(1);
      const application = new EffectApplication(registry, sessions, operations, rotations, transitions, initialize);
      yield* Effect.addFinalizer(() => Effect.sync(() => application.retire()));
      yield* application.resetSession;

      if (application.isDisposed) {
        return yield* Effect.interrupt;
      }

      return application;
    });
  }

  get isDisposed(): boolean {
    return !this.active;
  }

  get current(): EffectSession | undefined {
    return this.currentSession;
  }

  get resetSession(): Effect.Effect<void, E> {
    return Effect.flatMap(this.startRotation(), fiber => Fiber.join(fiber));
  }

  run<A, Error>(effect: Effect.Effect<A, Error, AtomRegistry.AtomRegistry>) {
    const awaitSession: Effect.Effect<EffectSession, unknown> = Effect.suspend(() => {
      const result = this.registry.get(this.session);

      if (result._tag === 'Success' && !result.waiting && !result.value.active && this.active) {
        return Effect.andThen(this.latestRotation, awaitSession);
      }

      return AtomRegistry.getResult(this.registry, this.session, { suspendOnWaiting: true });
    });

    return this.work(Effect.flatMap(awaitSession, target => target.run(effect)));
  }

  retire(): void {
    if (!this.active) {
      return;
    }

    this.active = false;
    this.transitionRevision++;
    this.currentSession?.retire();
  }

  get drainRegistrations(): Effect.Effect<void> {
    return Effect.uninterruptible(
      Effect.suspend(() => {
        this.retire();

        return Scope.close(this.rotations, Exit.void).pipe(
          Effect.ensuring(Scope.close(this.operations, Exit.void)),
          Effect.ensuring(Effect.suspend(() => this.currentSession?.drainRegistrations ?? Effect.void)),
        );
      }),
    );
  }

  private isAccepted(revision: number): boolean {
    return this.active && this.transitionRevision === revision;
  }

  private startRotation() {
    return Effect.uninterruptible(
      Effect.suspend(() => {
        if (!this.active) {
          return Effect.interrupt;
        }

        const revision = ++this.transitionRevision;
        this.currentSession?.retire();

        return Effect.map(Effect.forkIn(Effect.interruptible(this.rotate(revision)), this.rotations, { startImmediately: false }), fiber => {
          this.latestRotation = Fiber.join(fiber);

          return fiber;
        });
      }),
    );
  }

  private rotate(revision: number): Effect.Effect<void, E> {
    return Effect.gen({ self: this }, function* completeEffectSessionRotation() {
      const result = yield* Effect.exit(this.replaceSession(revision));

      if (Exit.isFailure(result) && !Cause.hasInterruptsOnly(result.cause)) {
        return yield* result;
      }

      if (!this.active) {
        return yield* Exit.isFailure(result) ? result : Effect.interrupt;
      }

      return yield* this.transitionRevision === revision ? result : this.latestRotation;
    });
  }

  private replaceSession(revision: number): Effect.Effect<void, E> {
    return this.transitions.withPermit(
      Effect.uninterruptibleMask(restore =>
        Effect.gen({ self: this }, function* replaceEffectSession() {
          if (!this.active) {
            return yield* Effect.interrupt;
          }

          if (!this.isAccepted(revision)) {
            return;
          }

          this.registry.set(this.session, AsyncResult.initial());
          const previous = this.currentSession;
          this.currentSession = undefined;

          if (previous) {
            yield* previous.close;
          }

          if (!this.isAccepted(revision)) {
            return;
          }

          const next = yield* restore(EffectSession.make(this.initialize, () => this.isAccepted(revision)).pipe(Scope.provide(this.sessions)));

          if (!this.isAccepted(revision) || !next.active) {
            yield* next.close;
            return;
          }

          this.currentSession = next;
          this.registry.set(this.session, AsyncResult.success(next));
        }).pipe(
          Effect.onError(cause =>
            Effect.sync(() => {
              if (this.isAccepted(revision)) {
                this.registry.set(this.session, AsyncResult.failure(cause));
              }
            }),
          ),
        ),
      ),
    );
  }
}
