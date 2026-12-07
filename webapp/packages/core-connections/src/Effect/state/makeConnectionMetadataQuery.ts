/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Cause, Effect, Exit } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type ConnectionInfoResource, isConnectionInfoParamEqual } from '../../ConnectionInfoResource.js';
import { ConnectionReadAwaitingConsent, connectionReadContinuity, isConnectionReadBlocked } from './ConnectionReadContinuity.js';
import { connectionReadStatusSnapshot } from './ConnectionReadStatuses.js';
import { connectionRowIdentity } from './ConnectionRows.js';

type MetadataQuery<A> = Atom.Atom<AsyncResult.AsyncResult<A, unknown>>;

export type ConnectionMetadataReader = Pick<
  ConnectionInfoResource,
  | 'captureReadContinuity'
  | 'get'
  | 'getException'
  | 'isReadAwaitingConsent'
  | 'load'
  | 'onClear'
  | 'onDataOutdated'
  | 'onItemDelete'
  | 'onItemUpdate'
  | 'refresh'
>;

export interface IConnectionMetadataEntry<A> {
  readonly demand: MetadataQuery<A>;
  readonly snapshot: MetadataQuery<A>;
  readonly load: (refresh?: boolean) => Promise<A>;
  readonly invalidate: () => void;
  readonly captureSeed: () => (value: A) => boolean;
}

export interface IConnectionMetadataQuery<A> {
  readonly entry: (session: EffectSession, connections: ConnectionMetadataReader, key: IConnectionInfoParams) => IConnectionMetadataEntry<A>;
  readonly read: (session: EffectSession, connections: ConnectionMetadataReader, key: IConnectionInfoParams) => Promise<A>;
  readonly empty: MetadataQuery<A>;
}

export function makeConnectionMetadataQuery<A, E>(
  emptyValue: A,
  fetch: (transport: GraphQLTransport['Service'], key: IConnectionInfoParams, enter: () => void) => Effect.Effect<A, E>,
): IConnectionMetadataQuery<A> {
  const empty = AsyncResult.success(emptyValue);
  const queries = new WeakMap<EffectSession, Map<string, IConnectionMetadataEntry<A>>>();

  function createEntry(session: EffectSession, connections: ConnectionMetadataReader, key: IConnectionInfoParams): IConnectionMetadataEntry<A> {
    const { registry } = session;
    const status = connectionReadStatusSnapshot(connectionRowIdentity(key));
    const awaitingConsent = Atom.make(get => get(status)?.awaitingConsent === true);
    const revision = Atom.make({ deleted: false }).pipe(Atom.keepAlive);
    const state = Atom.make<AsyncResult.AsyncResult<A, unknown>>(AsyncResult.initial()).pipe(Atom.keepAlive);
    type Fence = ReturnType<ConnectionInfoResource['captureReadContinuity']>;
    let settledFence: Fence | undefined;
    let flight: { readonly controller: AbortController; readonly fence: Fence; readonly promise: Promise<A> } | undefined;

    const updateRevision = (deleted: boolean) => {
      flight?.controller.abort();
      flight = undefined;
      Atom.batch(() => {
        registry.set(revision, { deleted });
        registry.set(state, deleted ? empty : AsyncResult.initial());
      });
    };

    const watch = Atom.make(get => {
      const matches = (event: ResourceKey<IConnectionInfoParams>) =>
        isResourceAlias(event) || ResourceKeyUtils.some(event, target => isConnectionInfoParamEqual(target, key));

      const invalidate = (event: ResourceKey<IConnectionInfoParams>) => {
        if (session.active && matches(event) && !session.registry.get(revision).deleted) {
          updateRevision(false);
        }
      };

      const update = (event: ResourceKey<IConnectionInfoParams>) => {
        if (session.active && matches(event) && session.registry.get(revision).deleted && connections.get(key)) {
          updateRevision(false);
        }
      };

      const remove = (event: ResourceKey<IConnectionInfoParams>) => {
        if (session.active && matches(event)) {
          updateRevision(true);
        }
      };

      connections.onDataOutdated.addHandler(invalidate);
      connections.onItemUpdate.addHandler(update);
      connections.onItemDelete.addHandler(remove);
      const clear = () => {
        if (session.active && !registry.get(revision).deleted) {
          updateRevision(false);
        }
      };

      connections.onClear.addHandler(clear);
      get.addFinalizer(() => {
        flight?.controller.abort();
        connections.onDataOutdated.removeHandler(invalidate);
        connections.onItemUpdate.removeHandler(update);
        connections.onItemDelete.removeHandler(remove);
        connections.onClear.removeHandler(clear);
      });
    }).pipe(Atom.keepAlive);

    function load(refresh = false): Promise<A> {
      if (!session.active) {
        return Promise.reject(new Error('The connection metadata session is no longer active'));
      }

      registry.get(watch);
      const fence = connections.captureReadContinuity(session);

      try {
        fence.enter();

        if (connections.isReadAwaitingConsent(key)) {
          throw new ConnectionReadAwaitingConsent();
        }
      } catch (error) {
        return Promise.reject(error);
      }

      if (flight) {
        if (flight.fence.current()) {
          return flight.promise;
        }

        flight.controller.abort();
      }

      const captured = registry.get(revision);

      if (captured.deleted) {
        return Promise.resolve(emptyValue);
      }

      const previous = registry.get(state);

      if (!refresh && settledFence?.current()) {
        if (previous._tag === 'Success' && connections.get(key)) {
          return Promise.resolve(previous.value);
        }

        if (previous._tag === 'Failure') {
          return Promise.reject(Cause.squash(previous.cause));
        }
      }

      const current = () => session.active && registry.get(revision) === captured;
      const assertCurrent = () => {
        fence.enter();

        if (connections.isReadAwaitingConsent(key)) {
          throw new ConnectionReadAwaitingConsent();
        }

        if (!current()) {
          throw new Error('The connection metadata query was superseded');
        }
      };

      const enter = () => {
        assertCurrent();

        if (!connections.get(key)) {
          throw new Error('The connection metadata query is no longer admitted');
        }
      };

      const request = Effect.gen(function* readConnectionMetadata() {
        yield* Effect.yieldNow;
        yield* Effect.try(assertCurrent);

        // Older consumers still admit connections through the primary resource.
        yield* Effect.tryPromise({
          try: () => (refresh && connections.getException(key) ? connections.refresh(key) : connections.load(key)),
          catch: cause => cause,
        });

        yield* Effect.try(enter);
        const transport = yield* Atom.get(sessionGraphQLTransport);

        if (!transport) {
          return yield* Effect.fail(new Error('The connection metadata session has no GraphQL transport'));
        }

        return yield* fetch(transport, key, enter);
      });

      const controller = new AbortController();
      const promise = fence
        .run(() => Effect.runPromiseExit(session.run(request), { signal: controller.signal }))
        .then(exit => {
          assertCurrent();

          if (Exit.isFailure(exit)) {
            const error = Cause.squash(exit.cause);

            if (isConnectionReadBlocked(error)) {
              throw error;
            }

            settledFence = fence;
            registry.set(state, AsyncResult.failure(exit.cause));
            throw error;
          }

          if (!connections.get(key)) {
            const error = new Error('The connection metadata query is no longer admitted');
            settledFence = fence;
            registry.set(state, AsyncResult.failure(Cause.fail(error)));
            throw error;
          }

          settledFence = fence;
          registry.set(state, AsyncResult.success(exit.value));

          return exit.value;
        })
        .finally(() => {
          controller.abort();

          if (flight?.controller === controller) {
            flight = undefined;
          }
        });

      flight = { controller, fence, promise };
      registry.set(state, previous._tag === 'Success' ? AsyncResult.waiting(previous) : AsyncResult.initial(true));

      return promise;
    }

    const snapshot = Atom.make(get => {
      if (!session.active || get.registry !== registry) {
        return empty;
      }

      const result = get(state);
      const continuous = !get(connectionReadContinuity).interrupted;
      const blocked = get(awaitingConsent);

      const deleted = get(revision).deleted;

      if (continuous && !blocked && (deleted || settledFence?.current())) {
        return result;
      }

      return result._tag === 'Success' ? AsyncResult.waiting(result) : AsyncResult.initial<A, unknown>(true);
    });

    const start = Atom.make(get => {
      get(revision);
      const continuity = get(connectionReadContinuity);
      const blocked = get(awaitingConsent);

      if (continuity.interrupted || blocked) {
        return Effect.void;
      }

      return Effect.yieldNow.pipe(Effect.andThen(Effect.tryPromise(() => load())), Effect.ignore);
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
      load,
      captureSeed: () => {
        registry.get(watch);
        const captured = registry.get(revision);
        const previous = registry.get(state);
        const idle = !flight;
        const fence = connections.captureReadContinuity(session);

        return value => {
          if (
            !idle ||
            !fence.current() ||
            captured.deleted ||
            registry.get(revision) !== captured ||
            registry.get(state) !== previous ||
            connections.isReadAwaitingConsent(key) ||
            !connections.get(key)
          ) {
            return false;
          }

          settledFence = fence;
          registry.set(state, AsyncResult.success(value));

          return true;
        };
      },
      invalidate: () => {
        if (session.active && !registry.get(revision).deleted) {
          updateRevision(false);
        }
      },
    };
  }

  function entry(
    session: EffectSession,
    connections: ConnectionMetadataReader,
    { projectId, connectionId }: IConnectionInfoParams,
  ): IConnectionMetadataEntry<A> {
    let forKey = queries.get(session);

    if (!forKey) {
      forKey = new Map();
      queries.set(session, forKey);
    }

    const id = JSON.stringify([projectId, connectionId]);
    let current = forKey.get(id);

    if (!current) {
      current = createEntry(session, connections, { projectId, connectionId });
      forKey.set(id, current);
    }

    return current;
  }

  return {
    empty: Atom.make(empty),
    entry,
    async read(session, connections, key) {
      const fence = connections.captureReadContinuity(session);
      const query = entry(session, connections, key);
      const value = await query.load(session.active && session.registry.get(query.snapshot)._tag === 'Failure');
      fence.enter();

      if (!session.active) {
        throw new Error('The connection metadata session is no longer active');
      }

      return structuredClone(value);
    },
  };
}
