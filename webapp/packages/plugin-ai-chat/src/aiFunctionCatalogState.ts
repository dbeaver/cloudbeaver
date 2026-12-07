/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import type { AiFunction } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Cause, Effect, Exit, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { readAIFunctions } from './readAIFunctions.js';

const binding = Atom.make(get => {
  const configuration = get(serverConfigurationState);
  const transport = get(sessionGraphQLTransport);

  return configuration && transport ? { configuration, transport, revision: get(configuration.revision) } : null;
}).pipe(Atom.keepAlive);

type Binding = NonNullable<Atom.Type<typeof binding>>;
type Catalog = readonly AiFunction[];
type CatalogResult = AsyncResult.AsyncResult<Catalog, unknown>;
type CatalogRecord = { readonly owner: Binding; readonly result: CatalogResult };

const initial: CatalogResult = AsyncResult.initial();
const record = Atom.make<CatalogRecord | null>(null).pipe(Atom.keepAlive);
const loading = Atom.make<{ readonly owner: Binding } | null>(null).pipe(Atom.keepAlive);
const flights = new WeakMap<EffectSession, { owner: Binding; signal: AbortSignal; cancel: () => void; read: Promise<void> }>();

export const aiFunctionCatalogSnapshot = Atom.make(get => {
  const owner = get(binding);
  const entry = get(record);
  const result = owner && entry ? entry.result : initial;

  return {
    data: Option.getOrUndefined(AsyncResult.value(result)),
    result: entry?.owner === owner ? result : initial,
    loading: get(loading)?.owner === owner,
    outdated: owner === null || entry?.owner !== owner,
  };
});

export function loadAIFunctionCatalog(session: EffectSession, demand: AbortSignal, retry: boolean): Promise<void> {
  const { registry } = session;
  const owner = session.active && !demand.aborted ? registry.get(binding) : null;

  if (!owner) {
    return Promise.resolve();
  }

  const pending = flights.get(session);

  if (pending?.owner === owner && !pending.signal.aborted) {
    return pending.read;
  }

  const previous = registry.get(record);

  if (!retry && previous?.owner === owner) {
    return previous.result._tag === 'Failure' ? Promise.reject(Cause.squash(previous.result.cause)) : Promise.resolve();
  }

  pending?.cancel();

  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, demand]);
  const attempt = { owner };
  const isCurrent = () => !signal.aborted && session.active && registry.get(binding) === owner;
  const enter = () => {
    if (!isCurrent()) {
      throw new Error('The AI function catalog read was superseded');
    }
  };

  const readCatalog = Effect.gen(function* readFunctionCatalog() {
    const configuration = yield* Atom.get(owner.configuration.query);
    yield* retry && configuration._tag === 'Failure' ? owner.configuration.refreshSnapshot : owner.configuration.readSnapshot;

    return yield* readAIFunctions.pipe(Effect.provide(owner.transport.protocolLayer), Effect.provideService(GraphQLRequestAdmission, { enter }));
  });

  const request = Effect.gen(function* loadFunctionCatalog() {
    yield* Effect.yieldNow;

    if (!isCurrent()) {
      return;
    }

    registry.set(loading, attempt);
    const result = yield* Effect.exit(readCatalog);

    if (!isCurrent()) {
      return;
    }

    if (Exit.isFailure(result)) {
      registry.set(record, { owner, result: AsyncResult.failureWithPrevious(result.cause, { previous: Option.fromUndefinedOr(previous?.result) }) });
      return yield* Effect.failCause(result.cause);
    }

    registry.set(record, { owner, result: AsyncResult.success(result.value) });
  });

  const read = Effect.runPromise(session.run(request), { signal })
    .catch(error => {
      if (isCurrent()) {
        throw error;
      }
    })
    .finally(() => {
      if (flights.get(session)?.read === read) {
        flights.delete(session);
      }

      if (session.active && registry.get(loading) === attempt) {
        registry.set(loading, null);
      }
    });

  flights.set(session, { owner, signal, cancel: () => controller.abort(), read });

  return read;
}
