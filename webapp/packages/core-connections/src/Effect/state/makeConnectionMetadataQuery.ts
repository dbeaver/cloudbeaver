/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Cause, Effect, Exit, Fiber, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionReadAwaitingConsent, ConnectionReadSuperseded, captureSessionReadFence } from './ConnectionReadContinuity.js';
import { connectionReadStatusSnapshot } from './ConnectionReadStatuses.js';
import { connectionDeleted, connectionRowIdentity } from './ConnectionRows.js';
import { captureConnectionRead, connectionMetadataAccess, readConnectionInventory } from './connectionInventory.js';

type MetadataResult<A> = AsyncResult.AsyncResult<A, unknown>;

export interface IConnectionMetadataEntry<A> {
  readonly demand: Atom.Atom<MetadataResult<A>>;
  readonly snapshot: Atom.Atom<MetadataResult<A>>;
  readonly read: (refresh?: boolean) => Effect.Effect<A, unknown>;
  readonly retry: (failure: MetadataResult<A>) => Effect.Effect<void, unknown>;
  readonly invalidate: () => void;
  readonly captureSeed: () => (value: A) => boolean;
}

export interface IConnectionMetadataQuery<A> {
  readonly entry: (session: EffectSession, key: IConnectionInfoParams) => IConnectionMetadataEntry<A>;
  readonly read: (session: EffectSession, key: IConnectionInfoParams) => Effect.Effect<A, unknown>;
  readonly empty: Atom.Atom<MetadataResult<A>>;
}

interface IMetadataRead<A> {
  readonly fiber: Fiber.Fiber<A, unknown>;
  callers: number;
}

export function makeConnectionMetadataQuery<A, E>(
  emptyValue: A,
  fetch: (transport: GraphQLTransport['Service'], key: IConnectionInfoParams, enter: () => void) => Effect.Effect<A, E>,
): IConnectionMetadataQuery<A> {
  const empty = AsyncResult.success(emptyValue);
  const initial = AsyncResult.initial<A, unknown>();
  const queries = new WeakMap<EffectSession, (id: string) => IConnectionMetadataEntry<A>>();

  function createEntry(session: EffectSession, id: string): IConnectionMetadataEntry<A> {
    const [projectId, connectionId] = JSON.parse(id) as [string, string];
    const key = { projectId, connectionId };
    const { registry } = session;
    const status = connectionReadStatusSnapshot(id);
    const access = connectionMetadataAccess(id);
    const generation = Atom.make(get => {
      const owner = { version: get(access), pending: undefined as IMetadataRead<A> | undefined };
      get.addFinalizer(() => {
        if (owner.pending) {
          Effect.runFork(Fiber.interrupt(owner.pending.fiber));
        }
      });

      return owner;
    }).pipe(Atom.setLazy(false), Atom.keepAlive);

    const state = Atom.make<{ readonly owner: Atom.Type<typeof generation>; readonly result: MetadataResult<A> } | null>(null).pipe(Atom.keepAlive);
    const snapshot = Atom.make(get => {
      if (!session.active || get.registry !== registry || get(connectionDeleted(id))) {
        return empty;
      }

      const owner = get(generation);
      const record = get(state);

      return !owner.version.blocked && record?.owner === owner ? record.result : initial;
    });

    function read(refresh = false): Effect.Effect<A, unknown> {
      return session.activate(
        Effect.uninterruptibleMask(restore =>
          Effect.gen(function* readMetadata() {
            const owner = registry.get(generation);
            const previous = registry.get(snapshot);
            const fence = captureSessionReadFence(session);
            yield* Effect.try({ try: fence.enter, catch: cause => cause });

            if (previous === empty) {
              return emptyValue;
            }

            if (owner.version.blocked) {
              return yield* Effect.fail(new ConnectionReadAwaitingConsent());
            }

            const current = () => fence.current() && registry.get(generation) === owner;

            if (!owner.pending && !refresh && previous._tag !== 'Initial' && (previous._tag === 'Failure' || captureConnectionRead(session, key)())) {
              return yield* AsyncResult.toExit(previous);
            }

            if (!owner.pending) {
              const request = Effect.gen(function* fetchMetadata() {
                if (!current()) {
                  return yield* Effect.interrupt;
                }

                yield* readConnectionInventory(session, { kind: 'exact', keys: [key] }, refresh && !!registry.get(status)?.exception);
                const admitted = captureConnectionRead(session, key);
                const transport = registry.get(sessionGraphQLTransport);
                const enter = () => {
                  if (!current() || !admitted() || registry.get(sessionGraphQLTransport) !== transport) {
                    throw new ConnectionReadSuperseded('Connection metadata was superseded');
                  }
                };

                yield* Effect.try({ try: enter, catch: cause => cause });

                if (!transport) {
                  return yield* Effect.fail(new Error('The connection metadata session has no GraphQL transport'));
                }

                const result = yield* fetch(transport, key, enter);
                yield* Effect.try({ try: enter, catch: cause => cause });

                return result;
              }).pipe(
                Effect.onExit(exit =>
                  Effect.sync(() => {
                    owner.pending = undefined;

                    if (current()) {
                      const result =
                        Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)
                          ? previous
                          : AsyncResult.fromExitWithPrevious(exit, Option.some(previous));

                      registry.set(state, { owner, result });
                    }
                  }),
                ),
              );

              const fiber = yield* Effect.forkScoped(Effect.interruptible(request), { startImmediately: false });
              owner.pending = { fiber, callers: 0 };
              registry.set(state, { owner, result: AsyncResult.waiting(previous) });
            }

            const pending = owner.pending;
            pending.callers++;
            const result = yield* Effect.exit(restore(Fiber.join(pending.fiber))).pipe(
              Effect.ensuring(
                Effect.suspend(() => (--pending.callers === 0 && owner.pending === pending ? Fiber.interrupt(pending.fiber) : Effect.void)),
              ),
            );

            if (!current()) {
              return yield* Effect.fail(new ConnectionReadSuperseded());
            }

            return yield* result;
          }),
        ),
      );
    }

    const start = Atom.make(get => {
      const owner = get(generation);
      return owner.version.blocked ? Effect.void : Effect.yieldNow.pipe(Effect.andThen(read()), Effect.ignore);
    });

    const demand = Atom.make(get => {
      if (!session.active || get.registry !== registry) {
        return empty;
      }

      get(start);

      return get(snapshot);
    });

    return {
      demand,
      snapshot,
      read,
      retry: failure =>
        Effect.suspend(() =>
          session.active && failure._tag === 'Failure' && registry.get(snapshot) === failure ? Effect.asVoid(read(true)) : Effect.void,
        ),
      captureSeed: () => {
        const owner = registry.get(generation);
        const previous = registry.get(state);
        const idle = !owner.pending;
        const admitted = captureConnectionRead(session, key);

        return value => {
          if (
            !idle ||
            !admitted() ||
            owner.pending ||
            owner.version.blocked ||
            registry.get(generation) !== owner ||
            registry.get(state) !== previous
          ) {
            return false;
          }

          registry.set(state, { owner, result: AsyncResult.success(value) });

          return true;
        };
      },
      invalidate: () => {
        if (session.active) {
          registry.refresh(generation);
        }
      },
    };
  }

  function entry(session: EffectSession, key: IConnectionInfoParams): IConnectionMetadataEntry<A> {
    let family = queries.get(session);

    if (!family) {
      family = Atom.family(id => createEntry(session, id));
      queries.set(session, family);
    }

    return family(connectionRowIdentity(key));
  }

  return {
    empty: Atom.make(empty),
    entry,
    read(session, key) {
      const query = entry(session, key);
      return Effect.suspend(() => query.read(session.active && session.registry.get(query.snapshot)._tag === 'Failure')).pipe(
        Effect.map(value => structuredClone(value)),
      );
    },
  };
}
