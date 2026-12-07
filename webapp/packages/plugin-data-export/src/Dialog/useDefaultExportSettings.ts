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
import { type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { getDataTransferDefaultParameters } from '@cloudbeaver/core-sdk/effect/data-transfer';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { AsyncResult, Atom } from 'effect/reactivity';

type Defaults = getDataTransferDefaultParameters.Result['settings'];
const read = GraphQLClient.make(GraphQLGroup.make(getDataTransferDefaultParameters)).pipe(
  Effect.flatMap(client => client.getDataTransferDefaultParameters()),
  Effect.map(result => result.settings),
);
const queries = new WeakMap<EffectSession, Atom.Atom<AsyncResult.AsyncResult<Defaults, Effect.Error<typeof read>>>>();
const unavailable = Atom.make(AsyncResult.success<Defaults | null>(null));

function queryFor(session: EffectSession, transport: GraphQLTransport['Service']) {
  let query = queries.get(session);

  if (!query) {
    query = Atom.make(session.run(read.pipe(Effect.provide(transport.protocolLayer))));
    queries.set(session, query);
  }

  return query;
}

export function useDefaultExportSettings(): Defaults {
  const session = useEffectSession();
  const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;

  const query: Atom.Atom<AsyncResult.AsyncResult<Defaults | null, Effect.Error<typeof read>>> =
    session && transport ? queryFor(session, transport) : unavailable;
  const refresh = useAtomRefresh(query);
  const defaults = useAtomSuspense(query, { includeFailure: true });

  if (defaults._tag === 'Failure') {
    throw new LoadingError(refresh, undefined, { cause: Cause.squash(defaults.cause) });
  }

  if (!defaults.value) {
    throw new Error('The data export dialog requires an Effect session');
  }

  return defaults.value;
}
