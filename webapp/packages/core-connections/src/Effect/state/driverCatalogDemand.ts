/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { DriverCatalogListRequest } from '../domain/DriverCatalog.js';
import { DriverCatalogNotFound } from '../domain/errors/DriverCatalogNotFound.js';
import { driverCatalogQuery, driverCatalogQueryKey, driverRowsQueryFromKey } from './DriverCatalogSnapshot.js';
import type { DriverCatalogState } from './createDriverCatalogState.js';
import { driverCatalogState } from './driverCatalogState.js';
import { DriverCatalogStateError } from './errors/DriverCatalogStateError.js';

const catalogEntries = new WeakMap<DriverCatalogState, ReturnType<typeof createDemandFamily>>();
const ready = AsyncResult.success(undefined);

function isReportableFailure<A, E>(result: AsyncResult.AsyncResult<A, E>, missing: boolean): result is AsyncResult.Failure<A, E> {
  if (result._tag !== 'Failure' || result.waiting || Cause.hasInterruptsOnly(result.cause)) {
    return false;
  }

  const error = Cause.squash(result.cause);

  if (error instanceof DriverCatalogNotFound) {
    return missing;
  }

  return !(error instanceof DriverCatalogStateError && ['AuthenticationRequired', 'Retired', 'Cleared', 'Invalidated'].includes(error.reason));
}

function createDemandFamily(session: EffectSession, catalog: DriverCatalogState) {
  return Atom.family((key: string) => createDemand(session, catalog, driverRowsQueryFromKey(key)));
}

export function driverCatalogDemand(
  session: EffectSession,
  catalog: DriverCatalogState,
  request: DriverCatalogListRequest,
): ReturnType<typeof createDemand> {
  const key = driverCatalogQueryKey(driverCatalogQuery(request));
  let entries = catalogEntries.get(catalog);

  if (!entries) {
    entries = createDemandFamily(session, catalog);
    catalogEntries.set(catalog, entries);
  }

  return entries(key);
}

function createDemand(session: EffectSession, catalog: DriverCatalogState, request: DriverCatalogListRequest) {
  const { registry } = session;
  const view = catalog.query(request);
  const active = () => session.active && registry.get(driverCatalogState) === catalog;
  const retryTicket = Atom.make<number | null>(null);
  const retention = catalog.retainQuery(request);
  const read = Atom.make(get => {
    if (get.registry !== registry || !active()) {
      return Effect.void;
    }

    const revision = get(catalog.revision);
    const epoch = get(catalog.clearRevision);
    const inputs = get(catalog.inputs);
    get(retention);
    get.mount(retryTicket);

    const snapshot = get.once(view);
    const forced = get.once(retryTicket) === epoch;

    if (!forced && snapshot.missing && snapshot.result._tag === 'Failure') {
      return Effect.failCause(snapshot.result.cause);
    }

    if (!forced && (snapshot.absent || snapshot.fresh)) {
      return Effect.void;
    }

    return session.run(
      Effect.yieldNow.pipe(
        Effect.andThen(
          Effect.suspend(() => {
            if (!active() || registry.get(catalog.revision) !== revision || registry.get(catalog.inputs) !== inputs) {
              return Effect.interrupt;
            }

            if (!inputs) {
              return Effect.fail(new DriverCatalogStateError({ sessionIncarnation: session.incarnation, reason: 'MissingInputs' }));
            }

            const retry = registry.get(retryTicket) === epoch;

            if (retry) {
              registry.set(retryTicket, null);
            }

            return (retry ? catalog.refreshSnapshot(request, epoch) : catalog.readSnapshot(request, epoch)).pipe(
              Effect.asVoid,
              Effect.catch(error => {
                if (error instanceof DriverCatalogStateError && error.reason === 'AuthenticationRequired') {
                  return Effect.void;
                }

                if (
                  error instanceof DriverCatalogStateError &&
                  (error.reason === 'Retired' || error.reason === 'Cleared' || error.reason === 'Invalidated')
                ) {
                  return Effect.interrupt;
                }

                return Effect.fail(error);
              }),
            );
          }),
        ),
      ),
    );
  });

  const retry = (epoch: number) => {
    if (!active() || registry.get(catalog.clearRevision) !== epoch) {
      return;
    }

    registry.set(retryTicket, epoch);
    registry.refresh(read);
  };

  const requiredProjection = Atom.make((get): AsyncResult.AsyncResult<unknown, unknown> => {
    const result = get(read);
    const snapshot = get(view);

    if (snapshot.absent && !snapshot.missing && !result.waiting && !snapshot.result.waiting) {
      return ready;
    }

    if (result.waiting || snapshot.result.waiting) {
      if (snapshot.complete) {
        return ready;
      }

      return result.waiting ? result : snapshot.result;
    }

    if (isReportableFailure(snapshot.result, snapshot.missing)) {
      return snapshot.result;
    }

    return isReportableFailure(result, snapshot.missing) ? result : ready;
  });

  const required = request.driverId ? requiredProjection : requiredProjection.pipe(Atom.keepAlive);

  const captureRetry = (failure: Extract<Atom.Type<typeof required>, { _tag: 'Failure' }>, isCurrent: () => boolean) => {
    const epoch = registry.get(catalog.clearRevision);
    const revision = registry.get(catalog.revision);
    const inputs = registry.get(catalog.inputs);
    const observed = registry.get(view).result;
    let retried = false;

    return () => {
      if (
        retried ||
        !isCurrent() ||
        !active() ||
        registry.get(catalog.clearRevision) !== epoch ||
        registry.get(catalog.revision) !== revision ||
        registry.get(catalog.inputs) !== inputs
      ) {
        return;
      }

      if (request.driverId) {
        const latest = registry.get(view);
        const evidenceReleased = latest.result._tag === 'Initial' && !latest.fresh;

        if (latest.result.waiting || (latest.result !== observed && !evidenceReleased)) {
          return;
        }
      } else if (registry.get(required) !== failure) {
        return;
      }

      retried = true;
      retry(epoch);
      registry.get(read);
    };
  };

  return Object.assign(read, { catalog, view, read, retry, required, captureRetry });
}
