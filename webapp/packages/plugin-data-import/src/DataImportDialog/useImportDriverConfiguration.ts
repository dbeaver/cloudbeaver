/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { ConnectionInfoResource, type IConnectionInfoParams, isConnectionInfoParamEqual } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { GraphQLRequestAdmission, type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetConnectionImportDriverConfigurationGraphQLGroup, type DriverConfiguration } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect, Option } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

interface IImportDriverConfiguration {
  readonly configuration: DriverConfiguration | null;
  readonly loading: boolean;
}

const missing: IImportDriverConfiguration = { configuration: null, loading: false };
const unavailable = Atom.make(missing);
const queries = new WeakMap<EffectSession, (key: string) => Atom.Atom<IImportDriverConfiguration>>();

function createQuery(
  session: EffectSession,
  transport: GraphQLTransport['Service'],
  connections: ConnectionInfoResource,
  connection: IConnectionInfoParams,
): Atom.Atom<IImportDriverConfiguration> {
  const deleted = Atom.make(false);
  const admissionRevision = Atom.make(0);
  const permitsRead = () => session.active && connections.get(connection)?.connected === true;
  const assertConnected = () => {
    if (!permitsRead()) {
      throw new Error(`Connection is not connected (${connection.projectId}, ${connection.connectionId})`);
    }
  };

  const read = Atom.make(
    session.run(
      Effect.gen(function* readConfiguration() {
        yield* Effect.yieldNow;
        yield* Effect.tryPromise(() => connections.load(connection));
        yield* Effect.try(assertConnected);
        const api = yield* GraphQLClient.make(GetConnectionImportDriverConfigurationGraphQLGroup);
        const result = yield* api.getConnectionImportDriverConfiguration(connection);
        yield* Effect.try(assertConnected);

        const match = result.connections.find(item => item.id === connection.connectionId && item.projectId === connection.projectId);

        return match?.driverConfiguration ?? (yield* Effect.fail(new Error(`Connection is not found (${connection.connectionId})`)));
      }).pipe(Effect.provide(transport.protocolLayer), Effect.provideService(GraphQLRequestAdmission, { enter: assertConnected })),
    ),
  );

  return Atom.make(get => {
    if (!session.active || get.registry !== session.registry || get(deleted)) {
      return missing;
    }

    get(admissionRevision);

    const affects = (key: ResourceKey<IConnectionInfoParams>) =>
      isResourceAlias(key) || ResourceKeyUtils.some(key, item => isConnectionInfoParamEqual(item, connection));

    const invalidate = (key: ResourceKey<IConnectionInfoParams>) => {
      if (session.active && affects(key)) {
        get.refresh(read);
      }
    };

    const remove = (key: ResourceKey<IConnectionInfoParams>) => {
      if (session.active && affects(key)) {
        get.set(deleted, true);
      }
    };

    const connectionUpdated = (key: ResourceKey<IConnectionInfoParams>) => {
      if (session.active && affects(key)) {
        session.registry.update(admissionRevision, revision => revision + 1);
      }
    };

    get.addFinalizer(() => {
      connections.onDataOutdated.removeHandler(invalidate);
      connections.onItemDelete.removeHandler(remove);
      connections.onItemUpdate.removeHandler(connectionUpdated);
    });

    connections.onDataOutdated.addHandler(invalidate);
    connections.onItemDelete.addHandler(remove);
    connections.onItemUpdate.addHandler(connectionUpdated);

    const result = get(read);

    return {
      configuration: permitsRead() ? Option.getOrNull(AsyncResult.value(result)) : null,
      loading: result._tag === 'Initial' || result.waiting,
    };
  });
}

function queryFor(session: EffectSession, transport: GraphQLTransport['Service'], connections: ConnectionInfoResource, key: IConnectionInfoParams) {
  let byConnection = queries.get(session);

  if (!byConnection) {
    byConnection = Atom.family((key: string) => createQuery(session, transport, connections, JSON.parse(key) as IConnectionInfoParams));
    queries.set(session, byConnection);
  }

  return byConnection(JSON.stringify({ projectId: key.projectId, connectionId: key.connectionId }));
}

export function useImportDriverConfiguration(key: IConnectionInfoParams): IImportDriverConfiguration {
  const session = useEffectSession();
  const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;
  const connectionInfoResource = useService(ConnectionInfoResource);
  const query = session && transport ? queryFor(session, transport, connectionInfoResource, key) : unavailable;

  return useAtomValue(query);
}
