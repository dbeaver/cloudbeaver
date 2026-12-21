/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { uuid } from '@cloudbeaver/core-utils';
import { Deferred, Effect, Equal, Exit, Scope } from 'effect';
import { AtomRegistry } from 'effect/reactivity';

import { createScopedWork, type EffectSessionWork } from './createScopedWork.js';

export type EffectSessionInitializer<E> = (
  work: EffectSessionWork,
  domain: Scope.Scope,
  incarnation: string,
  session: EffectSession,
) => Effect.Effect<void, E, Scope.Scope | AtomRegistry.AtomRegistry>;

export class EffectSession {
  private phase: 'Initializing' | 'Active' | 'Retired' | 'Closed' = 'Initializing';
  private closing = false;
  private readonly closed = Deferred.makeUnsafe<void>();
  private readonly retirementListeners = new Set<() => void>();
  private readonly work: EffectSessionWork;

  private constructor(
    readonly incarnation: string,
    readonly registry: AtomRegistry.AtomRegistry,
    private readonly scope: Scope.Closeable,
    private readonly registration: Scope.Closeable,
    private readonly operations: Scope.Closeable,
    private readonly ingress: Scope.Closeable,
    private readonly admitted: () => boolean,
  ) {
    Equal.byReferenceUnsafe(this);
    this.work = createScopedWork(operations, () => (this.phase === 'Initializing' || this.phase === 'Active') && this.admitted());
  }

  static make<E>(initialize: EffectSessionInitializer<E>, admitted: () => boolean) {
    return Effect.uninterruptibleMask(restore =>
      Effect.gen(function* acquireEffectSession() {
        const parent = yield* Effect.scope;
        const registration = yield* Scope.fork(parent, 'sequential');
        const scope = yield* Scope.make('sequential');

        return yield* Effect.gen(function* initializeEffectSession() {
          const registry = AtomRegistry.make();
          yield* Scope.addFinalizer(
            scope,
            Effect.sync(() => registry.dispose()),
          );

          const domain = yield* Scope.fork(scope, 'sequential');
          const bindings = yield* Scope.fork(scope, 'sequential');
          const operations = yield* Scope.fork(scope, 'sequential');
          const ingress = yield* Scope.fork(scope, 'sequential');
          const session = new EffectSession(uuid(), registry, scope, registration, operations, ingress, admitted);
          yield* Scope.addFinalizer(
            scope,
            Effect.sync(() => session.retire()),
          );

          yield* Scope.addFinalizerExit(registration, exit => (session.phase === 'Closed' ? Effect.void : session.closeWithExit(exit)));

          return yield* restore(
            Effect.gen(function* initializeAdmittedEffectSession() {
              if (session.phase !== 'Initializing' || !admitted()) {
                return yield* Effect.interrupt;
              }

              yield* initialize(session.work, domain, session.incarnation, session).pipe(
                Scope.provide(bindings),
                Effect.provideService(AtomRegistry.AtomRegistry, registry),
              );

              if (session.phase !== 'Initializing' || !admitted()) {
                return yield* Effect.interrupt;
              }

              session.phase = 'Active';

              return session;
            }),
          ).pipe(Effect.onError(cause => session.closeWithExit(Exit.failCause(cause))));
        }).pipe(
          Effect.onError(cause => Scope.close(scope, Exit.failCause(cause)).pipe(Effect.ensuring(Scope.close(registration, Exit.failCause(cause))))),
        );
      }),
    );
  }

  get active(): boolean {
    return this.phase === 'Active' && this.admitted();
  }

  get close(): Effect.Effect<void> {
    return this.closeWithExit(Exit.void);
  }

  retire(): void {
    if (this.phase === 'Retired' || this.phase === 'Closed') {
      return;
    }

    this.phase = 'Retired';

    for (const listener of this.retirementListeners) {
      try {
        listener();
      } catch (error) {
        console.error(error);
      }
    }

    this.retirementListeners.clear();
  }

  subscribeRetirement(listener: () => void): () => void {
    if (!this.active) {
      return () => {};
    }

    const subscription = () => listener();
    this.retirementListeners.add(subscription);

    return () => this.retirementListeners.delete(subscription);
  }

  get drainRegistrations(): Effect.Effect<void> {
    return Effect.uninterruptible(
      Effect.suspend(() => {
        this.retire();

        return Scope.close(this.operations, Exit.void).pipe(Effect.ensuring(Scope.close(this.ingress, Exit.void)));
      }),
    );
  }

  run<A, E>(effect: Effect.Effect<A, E, AtomRegistry.AtomRegistry>) {
    return Effect.suspend(() =>
      this.active ? this.work(Effect.provideService(effect, AtomRegistry.AtomRegistry, this.registry)) : Effect.interrupt,
    );
  }

  activate<A, E>(effect: Effect.Effect<A, E, Scope.Scope | AtomRegistry.AtomRegistry>) {
    return Effect.suspend(() =>
      this.active
        ? this.work(effect.pipe(Scope.provide(this.ingress), Effect.provideService(AtomRegistry.AtomRegistry, this.registry)))
        : Effect.interrupt,
    );
  }

  registerIngress<A, E>(effect: Effect.Effect<A, E, Scope.Scope | AtomRegistry.AtomRegistry>): A {
    return Effect.runSync(
      Effect.suspend(() =>
        this.active ? effect.pipe(Scope.provide(this.ingress), Effect.provideService(AtomRegistry.AtomRegistry, this.registry)) : Effect.interrupt,
      ),
    );
  }

  private closeWithExit(exit: Exit.Exit<unknown, unknown>): Effect.Effect<void> {
    return Effect.uninterruptible(
      Effect.suspend(() => {
        if (this.closing) {
          return Deferred.await(this.closed);
        }

        this.closing = true;
        this.retire();

        return Effect.flatMap(Effect.exit(Scope.close(this.scope, exit)), result => {
          this.phase = 'Closed';

          return Deferred.done(this.closed, result).pipe(Effect.andThen(Scope.close(this.registration, exit)), Effect.andThen(result));
        });
      }),
    );
  }
}
