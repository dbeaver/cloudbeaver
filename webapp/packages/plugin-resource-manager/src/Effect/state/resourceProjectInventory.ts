/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Cause, Deferred, Effect, Exit, Option, Semaphore } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { type Project, readResourceProjects } from '../domain/readResourceProjects.js';

interface InventorySnapshot {
  readonly generation: { readonly lane: Semaphore.Semaphore; readonly cleared: Deferred.Deferred<void> };
  readonly result: AsyncResult.AsyncResult<Project[], unknown>;
  readonly revision: number;
  readonly outdated: boolean;
}

function initialInventory(): InventorySnapshot {
  return {
    generation: { lane: Semaphore.makeUnsafe(1), cleared: Deferred.makeUnsafe<void>() },
    result: AsyncResult.initial<Project[], unknown>(),
    revision: 0,
    outdated: true,
  };
}

interface InventoryObserver {
  readonly beforeRead: Effect.Effect<boolean, unknown>;
  readonly updated: () => void;
  readonly failed: (cause: Cause.Cause<unknown>) => void;
  readonly outdated: () => void;
}

class ResourceProjectInventory {
  private readonly state = Atom.make(initialInventory()).pipe(Atom.keepAlive);

  constructor(private readonly session: EffectSession) {}

  get snapshot() {
    return this.session.registry.get(this.state);
  }

  clear(): void {
    const { generation } = this.snapshot;
    this.session.registry.set(this.state, initialInventory());
    Deferred.doneUnsafe(generation.cleared, Effect.void);
  }

  invalidate(): boolean {
    const current = this.snapshot;
    this.session.registry.set(this.state, {
      ...current,
      revision: current.revision + 1,
      outdated: current.outdated || !current.result.waiting,
    });

    return !current.result.waiting;
  }

  cleanError(): void {
    const current = this.snapshot;

    if (current.result._tag === 'Failure') {
      const previous = Option.getOrElse(current.result.previousSuccess, AsyncResult.initial<Project[], unknown>);
      const result = current.result.waiting ? AsyncResult.waiting(previous) : previous;
      this.session.registry.set(this.state, { ...current, result });
    }
  }

  wait() {
    const { generation } = this.snapshot;
    return Effect.raceFirst(generation.lane.withPermit(Effect.void), Deferred.await(generation.cleared));
  }

  capture(admitted: () => boolean, refresh: boolean, observer: InventoryObserver) {
    const { generation } = this.snapshot;
    const { registry } = this.session;
    const isCurrent = () => admitted() && this.snapshot.generation === generation;
    const read = generation.lane.withPermit(
      Effect.gen({ self: this }, function* loadResourceProjectInventory() {
        if (!isCurrent()) {
          return yield* Effect.interrupt;
        }

        const current = this.snapshot;

        if (!refresh) {
          if (current.result._tag === 'Failure') {
            return yield* Effect.failCause(current.result.cause);
          }

          if (!current.outdated && current.result._tag === 'Success') {
            return current.result.value;
          }
        }

        const shouldRead = yield* observer.beforeRead;

        if (!isCurrent()) {
          return yield* Effect.interrupt;
        }

        if (!shouldRead) {
          return Option.getOrElse(AsyncResult.value(this.snapshot.result), () => []);
        }

        if (refresh && this.invalidate()) {
          observer.outdated();
        }

        if (!isCurrent()) {
          return yield* Effect.interrupt;
        }

        const previous = this.snapshot;
        const transport = registry.get(sessionGraphQLTransport);
        const isAdmitted = () => isCurrent() && registry.get(sessionGraphQLTransport) === transport;
        const enter = () => {
          if (!isAdmitted()) {
            throw new Error('The resource project read was superseded');
          }
        };

        const request = transport
          ? readResourceProjects.pipe(Effect.provideService(GraphQLRequestAdmission, { enter }), Effect.provide(transport.protocolLayer))
          : Effect.fail(new Error('The resource project session has no GraphQL transport'));

        registry.set(this.state, { ...previous, result: AsyncResult.waiting(previous.result) });

        const exit = yield* Effect.try(enter).pipe(Effect.andThen(request), Effect.exit);

        if (!isCurrent()) {
          return yield* Effect.interrupt;
        }

        const latest = this.snapshot;
        const invalidated = latest.revision !== previous.revision;

        if (!isAdmitted() || (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause))) {
          registry.set(this.state, { ...latest, result: previous.result, outdated: true });
          return yield* Effect.interrupt;
        }

        const result = Exit.isSuccess(exit)
          ? AsyncResult.success(exit.value)
          : AsyncResult.failureWithPrevious(exit.cause, { previous: Option.some(previous.result) });

        registry.set(this.state, { ...latest, result, outdated: invalidated });

        if (isAdmitted()) {
          try {
            if (Exit.isSuccess(exit)) {
              observer.updated();
            } else {
              observer.failed(exit.cause);
            }
          } finally {
            if (invalidated && isAdmitted()) {
              observer.outdated();
            }
          }
        }

        return yield* exit;
      }),
    );

    return {
      isCurrent,
      read: Effect.raceFirst(read, Effect.andThen(Deferred.await(generation.cleared), Effect.interrupt)),
    };
  }
}

export const resourceProjectInventory = Atom.family((session: EffectSession) =>
  Atom.make(() => new ResourceProjectInventory(session)).pipe(Atom.keepAlive),
);
