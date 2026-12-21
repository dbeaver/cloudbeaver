/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetConnectionsToolsGraphQLGroup, type getConnectionsTools } from '@cloudbeaver/core-sdk/effect/connections';
import { Cause, Effect, Exit, Fiber, Option } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { connectionMetadataSource, readConnectionEvidence } from './connectionInventory.js';
import { connectionRowSnapshot, connectionRowIdentity } from './ConnectionRows.js';

export type ConnectionTools = getConnectionsTools.Result['connections'][number];
type ToolsResult = AsyncResult.AsyncResult<ConnectionTools | null, unknown>;

export interface IConnectionToolsQuery {
  readonly demanded: Atom.Atom<ToolsResult>;
  readonly snapshot: Atom.Atom<ToolsResult>;
  readonly read: (force?: boolean) => Effect.Effect<ConnectionTools | null, unknown>;
  readonly retry: (failure: ToolsResult) => Effect.Effect<void, unknown>;
}

const missing = AsyncResult.success<ConnectionTools | null>(null);
export const missingConnectionTools: Atom.Atom<ToolsResult> = Atom.make(missing);
const client = GraphQLClient.make(GetConnectionsToolsGraphQLGroup);
const catalogs = new WeakMap<EffectSession, (id: string) => IConnectionToolsQuery>();

export function connectionToolsQuery(session: EffectSession, key: IConnectionInfoParams): IConnectionToolsQuery {
  let catalog = catalogs.get(session);

  if (!catalog) {
    catalog = Atom.family((id: string) => {
      const [projectId, connectionId] = JSON.parse(id) as [string, string];
      return createQuery(session, { projectId, connectionId });
    });

    catalogs.set(session, catalog);
  }

  return catalog(connectionRowIdentity(key));
}

interface IToolsRead {
  readonly fiber: Fiber.Fiber<ConnectionTools, unknown>;
  callers: number;
}

function createQuery(session: EffectSession, key: IConnectionInfoParams): IConnectionToolsQuery {
  const { registry } = session;
  const source = connectionMetadataSource(key);
  const row = connectionRowSnapshot(connectionRowIdentity(key));
  const generation = Atom.make(get => {
    const version = get(source);
    const slot = { version, pending: undefined as IToolsRead | undefined };
    get.addFinalizer(() => {
      if (slot.pending) {
        Effect.runFork(Fiber.interrupt(slot.pending.fiber));
      }
    });

    return slot;
  }).pipe(Atom.setLazy(false), Atom.keepAlive);

  const state = Atom.make<{ readonly owner: Atom.Type<typeof generation>; readonly result: ToolsResult } | null>(null).pipe(Atom.keepAlive);
  const initial = AsyncResult.initial<ConnectionTools | null, unknown>();
  const snapshot = Atom.make(get => {
    if (!session.active || get.registry !== registry || get(source).blocked || !get(row)?.connected) {
      return missing;
    }

    const record = get(state);

    return record?.owner === get(generation) ? record.result : initial;
  });

  function read(force = false): Effect.Effect<ConnectionTools | null, unknown> {
    return session.activate(
      Effect.uninterruptibleMask(restore =>
        Effect.gen(function* readTools() {
          const owner = registry.get(generation);
          const previous = registry.get(snapshot);

          if (previous === missing) {
            return null;
          }

          if (!owner.pending && !force && previous._tag !== 'Initial') {
            return yield* AsyncResult.toExit(previous);
          }

          const current = () =>
            session.active && registry.get(generation) === owner && !owner.version.blocked && registry.get(row)?.connected === true;

          if (!owner.pending) {
            const request = Effect.gen(function* fetchTools() {
              if (!current()) {
                return yield* Effect.interrupt;
              }

              const evidence = yield* readConnectionEvidence(session, key);
              const transport = registry.get(sessionGraphQLTransport);
              const enter = () => {
                if (!current() || !evidence.isCurrent() || registry.get(sessionGraphQLTransport) !== transport) {
                  throw new Error('The connection tools query is no longer admitted');
                }
              };

              yield* Effect.try(enter);

              if (!transport) {
                return yield* Effect.fail(new Error('The connection tools session has no GraphQL transport'));
              }

              const result = yield* client.pipe(
                Effect.flatMap(api => api.getConnectionsTools(key)),
                Effect.provide(transport.protocolLayer),
                Effect.provideService(GraphQLRequestAdmission, { enter }),
              );

              yield* Effect.try(enter);
              const tools = result.connections.find(connection => connection.id === key.connectionId && connection.projectId === key.projectId);

              if (!tools) {
                return yield* Effect.fail(new Error('The connection tools query returned no matching connection'));
              }

              return tools;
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
          const exit = yield* Effect.exit(restore(Fiber.join(pending.fiber))).pipe(
            Effect.ensuring(
              Effect.suspend(() => (--pending.callers === 0 && owner.pending === pending ? Fiber.interrupt(pending.fiber) : Effect.void)),
            ),
          );

          if (!current()) {
            return null;
          }

          return yield* exit;
        }),
      ),
    );
  }

  const demand = Atom.make(get => {
    get(generation);
    return Effect.yieldNow.pipe(Effect.andThen(read()), Effect.ignore);
  });

  const demanded = Atom.make(get => {
    if (!session.active || get.registry !== registry) {
      return missing;
    }

    get(demand);

    return get(snapshot);
  });

  return {
    demanded,
    snapshot,
    read,
    retry: failure =>
      Effect.suspend(() =>
        session.active && failure._tag === 'Failure' && registry.get(snapshot) === failure ? Effect.asVoid(read(true)) : Effect.void,
      ),
  };
}
