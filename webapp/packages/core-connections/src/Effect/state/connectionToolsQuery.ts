/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetConnectionsToolsGraphQLGroup, type getConnectionsTools } from '@cloudbeaver/core-sdk/effect/connections';
import { Cause, Effect, Exit } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type ConnectionInfoResource, isConnectionInfoParamEqual } from '../../ConnectionInfoResource.js';
import { connectionReadContinuity } from './ConnectionReadContinuity.js';
import { connectionReadConsentPending } from './ConnectionReadStatuses.js';
import { connectionRowIdentity } from './ConnectionRows.js';

export type ConnectionTools = getConnectionsTools.Result['connections'][number];
type ToolsResult = AsyncResult.AsyncResult<ConnectionTools | null, unknown>;

export interface IConnectionToolsQuery {
  readonly demanded: Atom.Atom<ToolsResult>;
  readonly snapshot: Atom.Atom<ToolsResult>;
  readonly load: () => Promise<ConnectionTools | null>;
  readonly refresh: () => Promise<ConnectionTools | null>;
}

interface Flight {
  readonly controller: AbortController;
  readonly promise: Promise<ConnectionTools | null>;
}

const missing = AsyncResult.success<ConnectionTools | null>(null);
export const missingConnectionTools: Atom.Atom<ToolsResult> = Atom.make(missing);
const client = GraphQLClient.make(GetConnectionsToolsGraphQLGroup);
const catalogs = new WeakMap<EffectSession, Map<string, IConnectionToolsQuery>>();

export function connectionToolsQuery(session: EffectSession, connections: ConnectionInfoResource, key: IConnectionInfoParams): IConnectionToolsQuery {
  let entries = catalogs.get(session);

  if (!entries) {
    entries = new Map();
    catalogs.set(session, entries);
  }

  const id = JSON.stringify([key.projectId, key.connectionId]);
  let entry = entries.get(id);

  if (!entry) {
    entry = createQuery(session, connections, { projectId: key.projectId, connectionId: key.connectionId });
    entries.set(id, entry);
  }

  return entry;
}

function createQuery(session: EffectSession, connections: ConnectionInfoResource, key: IConnectionInfoParams): IConnectionToolsQuery {
  const { registry } = session;
  const state = Atom.make<ToolsResult>(AsyncResult.initial()).pipe(Atom.keepAlive);
  const epoch = Atom.make({ deleted: false }).pipe(Atom.keepAlive);
  const consent = connectionReadConsentPending(connectionRowIdentity(key));
  let flight: Flight | undefined;

  const track = Atom.make(get => {
    const matches = (event: ResourceKey<IConnectionInfoParams>) =>
      isResourceAlias(event) || ResourceKeyUtils.some(event, target => isConnectionInfoParamEqual(target, key));

    const initial = connections.get(key);
    let admitted = initial?.connected;
    let driver = initial?.driverId;

    const invalidate = (deleted: boolean) => {
      flight?.controller.abort();
      flight = undefined;
      Atom.batch(() => {
        registry.set(epoch, { deleted });
        registry.set(state, deleted ? missing : AsyncResult.initial());
      });
    };

    const outdated = (event: ResourceKey<IConnectionInfoParams>) => {
      if (session.active && matches(event) && !registry.get(epoch).deleted) {
        invalidate(false);
      }
    };

    const update = (event: ResourceKey<IConnectionInfoParams>) => {
      if (!session.active || !matches(event)) {
        return;
      }

      const next = connections.get(key);
      const changed = admitted !== next?.connected || driver !== next?.driverId;
      admitted = next?.connected;
      driver = next?.driverId;

      if (changed || (next && registry.get(epoch).deleted)) {
        invalidate(false);
      }
    };

    const remove = (event: ResourceKey<IConnectionInfoParams>) => {
      if (session.active && matches(event)) {
        admitted = undefined;
        driver = undefined;
        invalidate(true);
      }
    };

    connections.onDataOutdated.addHandler(outdated);
    connections.onItemUpdate.addHandler(update);
    connections.onItemDelete.addHandler(remove);
    const releaseContinuity = registry.subscribe(connectionReadContinuity, () => invalidate(registry.get(epoch).deleted));
    const releaseConsent = registry.subscribe(consent, () => invalidate(registry.get(epoch).deleted));
    get.addFinalizer(() => {
      flight?.controller.abort();
      releaseContinuity();
      releaseConsent();
      connections.onDataOutdated.removeHandler(outdated);
      connections.onItemUpdate.removeHandler(update);
      connections.onItemDelete.removeHandler(remove);
    });
  }).pipe(Atom.keepAlive);

  const snapshot = Atom.make(get =>
    session.active && get.registry === registry && !get(connectionReadContinuity).interrupted && !get(consent) ? get(state) : missing,
  );

  const demand = Atom.make(get => {
    get(epoch);

    return Effect.yieldNow.pipe(Effect.andThen(Effect.tryPromise(() => load(false))), Effect.ignore);
  });

  const demanded = Atom.make(get => {
    if (!session.active || get.registry !== registry) {
      return missing;
    }

    get(demand);

    return get(snapshot);
  });

  function load(force: boolean): Promise<ConnectionTools | null> {
    const fence = connections.captureReadContinuity(session);

    if (!fence.current() || connections.isReadAwaitingConsent(key)) {
      return Promise.resolve(null);
    }

    registry.get(track);

    if (flight) {
      return flight.promise;
    }

    const captured = registry.get(epoch);
    const previous = registry.get(state);

    if (captured.deleted || !connections.get(key)?.connected) {
      registry.set(state, missing);

      return Promise.resolve(null);
    }

    if (!force) {
      if (previous._tag === 'Success') {
        return Promise.resolve(previous.value);
      }

      if (previous._tag === 'Failure') {
        return Promise.reject(Cause.squash(previous.cause));
      }
    }

    const owned = () => fence.current() && registry.get(epoch) === captured && !connections.isReadAwaitingConsent(key);
    const current = () => owned() && connections.get(key)?.connected === true && !connections.isOutdated(key);
    const assertCurrent = () => {
      if (!current()) {
        throw new Error('The connection tools query is no longer admitted');
      }
    };

    const request = Effect.gen(function* readConnectionTools() {
      yield* Effect.yieldNow;

      if (!owned()) {
        return yield* Effect.interrupt;
      }

      yield* Effect.tryPromise(() => fence.run(() => connections.load(key)));
      yield* Effect.sync(assertCurrent);
      const transport = yield* Atom.get(sessionGraphQLTransport);

      if (!transport) {
        return yield* Effect.fail(new Error('The connection tools session has no GraphQL transport'));
      }

      const { connections: result } = yield* client.pipe(
        Effect.flatMap(api => api.getConnectionsTools(key)),
        Effect.provide(transport.protocolLayer),
        Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent }),
      );

      const tools = result.find(connection => isConnectionInfoParamEqual(key, { connectionId: connection.id, projectId: connection.projectId }));

      if (!tools) {
        return yield* Effect.fail(new Error('The connection tools query returned no matching connection'));
      }

      return tools;
    });

    const controller = new AbortController();
    const promise = Effect.runPromiseExit(session.run(request), { signal: controller.signal }).then(exit => {
      if (flight?.controller === controller) {
        flight = undefined;
      }

      if (!owned()) {
        return null;
      }

      if (!connections.get(key)?.connected) {
        registry.set(state, missing);

        return null;
      }

      if (Exit.isFailure(exit)) {
        registry.set(state, AsyncResult.failure(exit.cause));
        throw Cause.squash(exit.cause);
      }

      if (!current()) {
        registry.set(state, AsyncResult.initial());
        return null;
      }

      registry.set(state, AsyncResult.success(exit.value));

      return exit.value;
    });

    flight = { controller, promise };
    registry.set(state, AsyncResult.initial(true));

    return promise;
  }

  return { demanded, snapshot, load: () => load(false), refresh: () => load(true) };
}
