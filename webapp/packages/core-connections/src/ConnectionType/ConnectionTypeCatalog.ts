/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetConnectionTypesGraphQLGroup } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect, Exit, Option, Semaphore } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

import { type ConnectionType, NEW_CONNECTION_TYPE_SYMBOL, type NewConnectionType } from './ConnectionType.js';

type Catalog = ReadonlyMap<string, ConnectionType>;
export type ConnectionTypeResult = AsyncResult.AsyncResult<Catalog, unknown>;

export type ConnectionTypeChange = { readonly _tag: 'Upsert'; readonly type: ConnectionType } | { readonly _tag: 'Delete'; readonly id: string };

export const emptyConnectionTypes: Catalog = new Map();

interface ICatalogState {
  readonly types: Catalog;
  readonly status: AsyncResult.AsyncResult<void, unknown>;
}

export class ConnectionTypeCatalog {
  private readonly state = Atom.make<ICatalogState>({ types: emptyConnectionTypes, status: AsyncResult.initial() }).pipe(Atom.keepAlive);
  private readonly lane = Semaphore.makeUnsafe(1);
  private settledRevision = -1;
  private readCount = 0;

  readonly snapshot = Atom.map(this.state, state => state.types);
  private readonly demand = Atom.make(get => {
    const configuration = get(serverConfigurationState);

    if (configuration) {
      get(configuration.revision);
    }

    return this.load(false).pipe(Effect.ignore);
  }).pipe(Atom.keepAlive);

  readonly query = Atom.make(get => {
    get(this.demand);

    const { status, types } = get(this.state);

    return AsyncResult.map(status, () => types);
  });

  constructor(
    readonly session: EffectSession,
    private readonly invalidateConnections: (ids: ReadonlySet<string>) => void,
  ) {}

  get(id: string): ConnectionType | undefined {
    return this.session.active ? this.session.registry.get(this.snapshot).get(id) : undefined;
  }

  read(force = false): Promise<Catalog> {
    if (force && this.session.active) {
      this.session.registry.update(this.state, state =>
        state.status._tag === 'Failure' && Option.isNone(state.status.previousSuccess) ? { ...state, status: AsyncResult.initial(true) } : state,
      );
    }

    return Effect.runPromise(this.load(force));
  }

  mutate<A, E>(request: Effect.Effect<A, E, GraphQLRequestAdmission>, acknowledge: (result: A) => ConnectionTypeChange | undefined): Promise<A> {
    const assertCurrent = () => {
      if (!this.session.active) {
        throw new Error('The connection type session is no longer active');
      }
    };

    return Effect.runPromise(
      this.lane.withPermit(
        Effect.gen({ self: this }, function* applyAcknowledgement() {
          yield* Effect.try(assertCurrent);
          const value = yield* request.pipe(Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent }));

          if (this.session.active) {
            const change = acknowledge(value);

            if (change) {
              this.applyChange(change);
            }
          }

          return value;
        }),
      ),
    );
  }

  clearNewFlags(): void {
    if (!this.session.active) {
      return;
    }

    const registry = this.session.registry;

    registry.update(this.state, state => {
      const { types } = state;
      let next: Map<string, ConnectionType> | undefined;

      for (const [id, type] of types) {
        if ((type as Partial<NewConnectionType>)[NEW_CONNECTION_TYPE_SYMBOL]) {
          next ??= new Map(types);
          next.set(id, Object.freeze({ ...type, [NEW_CONNECTION_TYPE_SYMBOL]: false }));
        }
      }

      return next ? { ...state, types: next } : state;
    });
  }

  private load(force: boolean): Effect.Effect<Catalog, unknown> {
    return this.session.run(
      Effect.suspend(() => {
        const requested = this.readCount;

        return this.lane.withPermit(
          Effect.gen({ self: this }, function* synchronizeCatalog() {
            yield* Effect.yieldNow;
            const { registry } = this.session;
            const configuration = registry.get(serverConfigurationState);
            const revision = configuration ? registry.get(configuration.revision) : 0;
            const previous = registry.get(this.state).status;

            if (this.settledRevision === revision && (!force || requested !== this.readCount)) {
              if (previous._tag === 'Failure') {
                return yield* Effect.failCause(previous.cause);
              }

              if (previous._tag === 'Success') {
                return registry.get(this.snapshot);
              }
            }

            const current = () =>
              this.session.active &&
              registry.get(serverConfigurationState) === configuration &&
              (!configuration || registry.get(configuration.revision) === revision);

            const assertCurrent = () => {
              if (!current()) {
                throw new Error('The connection type catalog is no longer current');
              }
            };

            registry.update(this.state, state => ({ ...state, status: AsyncResult.waiting(previous) }));
            const read = Effect.gen(function* fetchConnectionTypes() {
              if (configuration) {
                const configResult = yield* Atom.get(configuration.query);
                yield* force && configResult._tag === 'Failure' ? configuration.refreshSnapshot : configuration.readSnapshot;
              }

              const transport = yield* Atom.get(sessionGraphQLTransport);

              if (!transport) {
                return yield* Effect.fail(new Error('The connection type session has no GraphQL transport'));
              }

              return yield* GraphQLClient.make(GetConnectionTypesGraphQLGroup).pipe(
                Effect.flatMap(client => client.getConnectionTypes()),
                Effect.provide(transport.protocolLayer),
                Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent }),
              );
            });

            const fetched = yield* Effect.exit(read);

            if (!current()) {
              return yield* Effect.interrupt;
            }

            this.settledRevision = revision;
            this.readCount++;
            const prior = registry.get(this.snapshot);

            if (Exit.isFailure(fetched)) {
              registry.update(this.state, state => ({
                ...state,
                status: AsyncResult.failureWithPrevious(fetched.cause, { previous: Option.some(state.status) }),
              }));

              return yield* Effect.failCause(fetched.cause);
            }

            const types = new Map(
              fetched.value.types.map(type => [
                type.id,
                Object.freeze({
                  ...type,
                  description: type.description ?? undefined,
                  colorDark: type.colorDark ?? undefined,
                }),
              ]),
            );

            registry.set(this.state, { types, status: AsyncResult.success(undefined) });
            this.invalidateConnections(new Set([...prior.keys(), ...types.keys()]));

            return types;
          }),
        );
      }),
    );
  }

  private applyChange(change: ConnectionTypeChange): void {
    const registry = this.session.registry;
    const next = new Map(registry.get(this.snapshot));
    const id = change._tag === 'Upsert' ? change.type.id : change.id;

    if (change._tag === 'Upsert') {
      next.set(id, Object.freeze({ ...change.type }));
    } else {
      next.delete(id);
    }

    registry.update(this.state, state => ({ ...state, types: next }));
    this.invalidateConnections(new Set([id]));
  }
}
