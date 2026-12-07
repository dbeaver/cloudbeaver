/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomRefresh, useAtomSuspense } from '@effect/atom-react';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { getDataTransferImportProcessors, getDataTransferProcessors } from '@cloudbeaver/core-sdk/effect/data-transfer';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect, Option } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

export type TransferProcessor = getDataTransferProcessors.Result['processors'][number];

const client = GraphQLClient.make(GraphQLGroup.make(getDataTransferProcessors, getDataTransferImportProcessors));
const operations = {
  import: Effect.flatMap(client, api => api.getDataTransferImportProcessors()),
  export: Effect.flatMap(client, api => api.getDataTransferProcessors()),
};

type Direction = keyof typeof operations;
type Catalog = readonly TransferProcessor[];
type CatalogResult = AsyncResult.AsyncResult<Catalog, unknown>;

const empty: Catalog = [];
const unavailable: Atom.Atom<CatalogResult> = Atom.make(AsyncResult.success(empty));
const configuration = Atom.make(get => {
  const state = get(serverConfigurationState);

  return state ? Option.getOrNull(AsyncResult.value(get(state.query))) : null;
});
const catalogs = new WeakMap<EffectSession, (direction: Direction) => Atom.Atom<CatalogResult>>();

function catalogFor(session: EffectSession, transport: GraphQLTransport['Service'], direction: Direction): Atom.Atom<CatalogResult> {
  let byDirection = catalogs.get(session);

  if (!byDirection) {
    byDirection = Atom.family((direction: Direction) =>
      Atom.make(get => {
        const state = get(serverConfigurationState);
        const snapshot = get(configuration);
        const admitted = state && !snapshot ? Effect.asVoid(state.readSnapshot) : Effect.void;

        return session.run(
          Effect.andThen(admitted, operations[direction]).pipe(
            Effect.provide(transport.protocolLayer),
            Effect.map(result => result.processors),
          ),
        );
      }),
    );
    catalogs.set(session, byDirection);
  }

  return byDirection(direction);
}

export function useTransferProcessors(direction: Direction): Catalog {
  const session = useEffectSession();
  const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;
  const query = session && transport ? catalogFor(session, transport, direction) : unavailable;
  const refresh = useAtomRefresh(query);
  const result = useAtomSuspense(query, { includeFailure: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(refresh, undefined, { cause: Cause.squash(result.cause) });
  }

  return result.value;
}
