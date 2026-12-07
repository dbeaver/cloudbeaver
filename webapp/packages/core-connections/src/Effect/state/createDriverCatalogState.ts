/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSessionWork } from '@cloudbeaver/core-root/Effect/lifecycle/createScopedWork.js';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import type { DatabaseDriver } from '@cloudbeaver/core-sdk/effect/connections';
import { Cause, type Context, Effect, Exit, HashMap, Option, Semaphore } from 'effect';
import { Atom, AtomRegistry, AsyncResult } from 'effect/reactivity';

import type { DriverCatalog, DriverCatalogListRequest } from '../domain/DriverCatalog.js';
import { DriverCatalogIncompleteSelection } from '../domain/errors/DriverCatalogIncompleteSelection.js';
import { DriverCatalogNotFound } from '../domain/errors/DriverCatalogNotFound.js';
import type { DriverCatalogInputs } from './DriverCatalogInputs.js';
import {
  driverCatalogEntryFresh,
  driverCatalogGroups,
  driverCatalogLibraryEpoch,
  driverCatalogLibraryEpochMatches,
  driverCatalogQuery,
  driverCatalogQueryKey,
  driverCatalogSelection,
  driverLibrariesQuery,
  driverRowsQueryFromKey,
  emptyDriverCatalogSnapshot,
  freezeDriverCatalogValue,
  immutableDriverCatalogPayload,
  mergeDriverCatalogEntry,
  staleDriverCatalogEntry,
  type DriverCatalogFailure,
  type DriverCatalogLibraries,
  type DriverCatalogLibraryEpoch,
  type DriverCatalogQuery,
  type DriverCatalogReceipt,
  type DriverCatalogRequestState,
  type DriverCatalogSnapshot,
  type DriverCatalogWriteReceipt,
  type DriverCatalogWriteRequest,
  type DriverCatalogWriteToken,
  type DriverRowsQuery,
} from './DriverCatalogSnapshot.js';
import { DriverCatalogStateError } from './errors/DriverCatalogStateError.js';

function lookup<A>(map: HashMap.HashMap<string, A>, key: string): A | undefined {
  return Option.getOrUndefined(HashMap.get(map, key));
}

function requestState(snapshot: DriverCatalogSnapshot, key: string): DriverCatalogRequestState {
  return lookup(snapshot.requests, key) ?? Object.freeze({ result: AsyncResult.initial(), settled: false, ticket: 0 });
}

function requestNotFound(status: DriverCatalogRequestState): boolean {
  return (
    status.settled &&
    status.result._tag === 'Failure' &&
    Option.exists(Cause.findErrorOption(status.result.cause), error => error instanceof DriverCatalogNotFound)
  );
}

function stopWaiting(result: DriverCatalogRequestState['result']): DriverCatalogRequestState['result'] {
  switch (result._tag) {
    case 'Initial':
      return AsyncResult.initial();
    case 'Success':
      return AsyncResult.success(result.value, { timestamp: result.timestamp });
    case 'Failure':
      return AsyncResult.failure(result.cause, { previousSuccess: result.previousSuccess });
  }
}

function fence(snapshot: DriverCatalogSnapshot): DriverCatalogSnapshot {
  return Object.freeze({
    ...snapshot,
    revision: snapshot.revision + 1,
    requests: HashMap.map(snapshot.requests, request => Object.freeze({ ...request, result: stopWaiting(request.result), settled: false })),
  });
}

function queryFresh(snapshot: DriverCatalogSnapshot, query: DriverCatalogQuery): boolean {
  if (query._tag === 'Libraries') {
    return !HashMap.has(snapshot.tombstones, query.driverId) && lookup(snapshot.libraries, query.driverId)?.fresh === true;
  }

  if (query.driverId !== null) {
    return !HashMap.has(snapshot.tombstones, query.driverId) && driverCatalogEntryFresh(lookup(snapshot.drivers, query.driverId), query.selection);
  }

  return (
    snapshot.membership.complete &&
    snapshot.membership.fresh &&
    snapshot.membership.ids.every(id => driverCatalogEntryFresh(lookup(snapshot.drivers, id), query.selection))
  );
}

function queryComplete(snapshot: DriverCatalogSnapshot, query: DriverCatalogQuery): boolean {
  if (query._tag === 'Libraries') {
    return HashMap.has(snapshot.libraries, query.driverId);
  }

  const complete = (id: string) => {
    const entry = lookup(snapshot.drivers, id);

    return (
      entry?.fields.base.complete === true &&
      driverCatalogGroups.every(([include, field]) => !query.selection[include] || entry.fields[field].complete)
    );
  };

  return query.driverId === null ? snapshot.membership.complete && snapshot.membership.ids.every(complete) : complete(query.driverId);
}

function missingSelection(snapshot: DriverCatalogSnapshot, query: DriverRowsQuery) {
  const { driverId, selection } = query;

  if (driverId === null) {
    return selection;
  }

  const entry = lookup(snapshot.drivers, driverId);

  return driverCatalogSelection(
    Object.fromEntries(driverCatalogGroups.map(([include, field]) => [include, selection[include] && entry?.fields[field].fresh !== true])),
  );
}

function invalidateSnapshot(snapshot: DriverCatalogSnapshot, driverId: string | null, librariesOnly = false): DriverCatalogSnapshot {
  return fence({
    ...snapshot,
    membership: librariesOnly ? snapshot.membership : Object.freeze({ ...snapshot.membership, fresh: false }),
    drivers: librariesOnly
      ? snapshot.drivers
      : HashMap.map(snapshot.drivers, (entry, id) => (driverId === null || driverId === id ? staleDriverCatalogEntry(entry) : entry)),
    libraries: HashMap.map(snapshot.libraries, (libraries, id) =>
      driverId === null || driverId === id ? Object.freeze({ ...libraries, fresh: false }) : libraries,
    ),
  });
}

function clearLibrarySnapshot(current: DriverCatalogSnapshot, driverId?: string): DriverCatalogSnapshot {
  const key = driverId === undefined ? undefined : driverCatalogQueryKey({ _tag: 'Libraries', driverId });

  return Object.freeze({
    ...current,
    libraries: driverId === undefined ? HashMap.empty<string, DriverCatalogLibraries>() : HashMap.remove(current.libraries, driverId),
    libraryClearEpoch: driverId === undefined ? current.libraryClearEpoch + 1 : current.libraryClearEpoch,
    libraryClearEpochs:
      driverId === undefined
        ? HashMap.empty<string, number>()
        : HashMap.set(current.libraryClearEpochs, driverId, (lookup(current.libraryClearEpochs, driverId) ?? 0) + 1),
    requests: HashMap.filter(current.requests, (_request, requestKey) =>
      key === undefined ? !requestKey.startsWith('["Libraries",') : requestKey !== key,
    ),
  });
}

function removeDriver(current: DriverCatalogSnapshot, driverId: string): DriverCatalogSnapshot {
  return {
    ...clearLibrarySnapshot(current, driverId),
    drivers: HashMap.remove(current.drivers, driverId),
    membership: Object.freeze({
      ...current.membership,
      ids: Object.freeze(current.membership.ids.filter(id => id !== driverId)),
      fresh: false,
    }),
    tombstones: HashMap.set(current.tombstones, driverId, current.revision + 1),
  };
}

function driverNotFound(cause: Cause.Cause<unknown>, driverId: string): boolean {
  return Option.exists(Cause.findErrorOption(cause), error => error instanceof DriverCatalogNotFound && error.driverId === driverId);
}

export function createDriverCatalogState(service: Context.Service.Shape<typeof DriverCatalog>, work: EffectSessionWork, sessionIncarnation: string) {
  const cache = Atom.make<DriverCatalogSnapshot>(emptyDriverCatalogSnapshot()).pipe(Atom.keepAlive);
  const inputs = Atom.make<DriverCatalogInputs | null>(null).pipe(Atom.keepAlive);
  const lane = Semaphore.makeUnsafe(1);
  const tokens = new WeakSet<DriverCatalogWriteToken>();
  let active = true;
  let ticket = 0;

  const unavailable = (reason: DriverCatalogStateError['reason'], driverId?: string | null, cause?: unknown) =>
    new DriverCatalogStateError({ sessionIncarnation, reason, driverId, cause });

  const modifyCache = <A>(f: (current: DriverCatalogSnapshot, input: DriverCatalogInputs | null) => [A, DriverCatalogSnapshot]) =>
    Effect.map(AtomRegistry.AtomRegistry, registry => registry.modify(cache, current => f(current, registry.get(inputs))));

  const snapshot = Atom.make(get => get(cache));
  const revision = Atom.make(get => get(cache).revision);
  const clearRevision = Atom.make(get => get(cache).clearEpoch);
  const driver = Atom.family((driverId: string) => Atom.make(get => lookup(get(cache).drivers, driverId)));
  const libraries = Atom.family((driverId: string) => Atom.make(get => lookup(get(cache).libraries, driverId)));
  const listedDrivers = Atom.make(get => {
    const current = get(cache);

    return Object.freeze(
      current.membership.ids.flatMap(id => {
        const entry = lookup(current.drivers, id);

        return entry ? [entry.payload] : [];
      }),
    );
  });

  const retention = Atom.family((key: string) =>
    Atom.make(get => {
      get.addFinalizer(() => {
        if (active) {
          get.registry.update(cache, current =>
            HashMap.has(current.requests, key) ? Object.freeze({ ...current, requests: HashMap.remove(current.requests, key) }) : current,
          );
        }
      });
    }),
  );

  const driverViews = Atom.family((key: string) => {
    const captured = driverRowsQueryFromKey(key);

    return Atom.make(get => {
      get(retention(key));
      const current = get(cache);
      const status = requestState(current, key);
      const entry = captured.driverId === null ? undefined : lookup(current.drivers, captured.driverId);
      const fresh = queryFresh(current, captured);
      const missing = captured.driverId !== null && !entry && requestNotFound(status);
      const absent = captured.driverId !== null && (HashMap.has(current.tombstones, captured.driverId) || missing);

      return Object.freeze({
        result: status.result,
        drivers: captured.driverId === null ? get(listedDrivers) : Object.freeze(entry && !absent ? [entry.payload] : []),
        complete: queryComplete(current, captured),
        absent,
        missing,
        fresh,
        current: active && fresh && status.settled && status.result._tag === 'Success' && !status.result.waiting,
        needsRefresh: !status.settled || !fresh,
      });
    });
  });

  const query = (request: DriverCatalogListRequest = {}) => driverViews(driverCatalogQueryKey(driverCatalogQuery(request)));

  const libraryQuery = Atom.family((driverId: string) =>
    Atom.make(get => {
      const captured = driverLibrariesQuery(driverId);
      const key = driverCatalogQueryKey(captured);
      get(retention(key));
      const current = get(cache);
      const status = requestState(current, key);
      const fresh = queryFresh(current, captured);

      return Object.freeze({
        result: status.result,
        driverList: lookup(current.libraries, driverId)?.driverList,
        complete: queryComplete(current, captured),
        fresh,
        current: active && fresh && status.settled && status.result._tag === 'Success' && !status.result.waiting,
        needsRefresh: !status.settled || !fresh,
      });
    }),
  );

  const receipt = (current: DriverCatalogSnapshot, key: string): DriverCatalogReceipt =>
    Object.freeze({
      sessionIncarnation,
      clearEpoch: current.clearEpoch,
      revision: current.revision,
      key,
    });

  const readResult = (result: DriverCatalogRequestState['result']) => {
    if (result._tag === 'Success') {
      return Effect.succeed(result.value);
    }

    return result._tag === 'Failure' ? Effect.failCause(result.cause) : Effect.fail(unavailable('Invalidated'));
  };

  const readGuard = (
    current: DriverCatalogSnapshot,
    expected: DriverCatalogSnapshot,
    input: DriverCatalogInputs | null,
    expectedInput: DriverCatalogInputs,
    query: DriverCatalogQuery,
    libraryEpoch: DriverCatalogLibraryEpoch | undefined,
  ) => {
    if (!active) {
      return unavailable('Retired');
    }

    if (current.clearEpoch !== expected.clearEpoch) {
      return unavailable('Cleared');
    }

    if (query._tag === 'Libraries' && !driverCatalogLibraryEpochMatches(current, query.driverId, libraryEpoch)) {
      return unavailable('Cleared', query.driverId);
    }

    return current.revision !== expected.revision || input !== expectedInput ? unavailable('Invalidated') : undefined;
  };

  const read = (captured: DriverCatalogQuery, force: boolean, expectedClearEpoch?: number, expectedLibraryEpoch?: DriverCatalogLibraryEpoch) => {
    const key = driverCatalogQueryKey(captured);

    return work(
      Effect.scoped(
        Effect.gen(function* captureDriverCatalogRead() {
          if (!active) {
            return yield* unavailable('Retired', captured.driverId);
          }

          yield* Atom.mount(retention(key));
          const entered = yield* Atom.get(cache);
          const clearEpoch = expectedClearEpoch ?? entered.clearEpoch;
          const libraryEpoch =
            captured._tag === 'Libraries' ? (expectedLibraryEpoch ?? driverCatalogLibraryEpoch(entered, captured.driverId)) : undefined;

          if (
            entered.clearEpoch !== clearEpoch ||
            (captured._tag === 'Libraries' && !driverCatalogLibraryEpochMatches(entered, captured.driverId, libraryEpoch))
          ) {
            return yield* unavailable('Cleared', captured.driverId);
          }

          const requested = requestState(entered, key);

          return yield* lane.withPermit(
            Effect.gen(function* readDriverCatalog() {
              if (!active) {
                return yield* unavailable('Retired', captured.driverId);
              }

              const start = yield* Atom.get(cache);

              if (start.clearEpoch !== clearEpoch) {
                return yield* unavailable('Cleared', captured.driverId);
              }

              if (captured._tag === 'Libraries' && !driverCatalogLibraryEpochMatches(start, captured.driverId, libraryEpoch)) {
                return yield* unavailable('Cleared', captured.driverId);
              }

              const input = yield* Atom.get(inputs);

              if (!input) {
                return yield* unavailable('MissingInputs', captured.driverId);
              }

              const previous = requestState(start, key);
              const shared = requested.ticket !== previous.ticket || requested.result.waiting;
              const fresh = queryFresh(start, captured);
              const supersededMiss =
                captured._tag === 'Drivers' &&
                captured.driverId !== null &&
                HashMap.has(start.drivers, captured.driverId) &&
                requestNotFound(previous);

              if (!supersededMiss && previous.settled && !previous.result.waiting && (shared || !force)) {
                if (previous.result._tag === 'Success' ? fresh : shared || !fresh || requestNotFound(previous)) {
                  yield* yield* modifyCache((current, latestInput): [Exit.Exit<void, DriverCatalogStateError>, DriverCatalogSnapshot] => {
                    const error = readGuard(current, start, latestInput, input, captured, libraryEpoch);

                    return [error ? Exit.fail(error) : Exit.void, current];
                  });

                  return yield* readResult(previous.result);
                }
              }

              if (!force && fresh) {
                return yield* yield* modifyCache(
                  (current, latestInput): [Exit.Exit<DriverCatalogReceipt, DriverCatalogStateError>, DriverCatalogSnapshot] => {
                    const error = readGuard(current, start, latestInput, input, captured, libraryEpoch);

                    if (error) {
                      return [Exit.fail(error), current];
                    }

                    const accepted = receipt(current, key);

                    return [
                      Exit.succeed(accepted),
                      Object.freeze({
                        ...current,
                        requests: HashMap.set(
                          current.requests,
                          key,
                          Object.freeze({ result: AsyncResult.success(accepted), settled: true, ticket: ++ticket }),
                        ),
                      }),
                    ];
                  },
                );
              }

              const requestTicket = ++ticket;
              yield* yield* modifyCache((current, latestInput): [Exit.Exit<void, DriverCatalogStateError>, DriverCatalogSnapshot] => {
                const error = readGuard(current, start, latestInput, input, captured, libraryEpoch);

                if (error) {
                  return [Exit.fail(error), current];
                }

                return [
                  Exit.void,
                  Object.freeze({
                    ...current,
                    requests: HashMap.set(
                      current.requests,
                      key,
                      Object.freeze({
                        result: AsyncResult.waiting(requestState(current, key).result),
                        settled: false,
                        ticket: requestTicket,
                      }),
                    ),
                  }),
                ];
              });

              const result = yield* Effect.exit(
                Effect.gen(function* readAdmittedDriverCatalog() {
                  if (captured._tag === 'Libraries' && HashMap.has(start.tombstones, captured.driverId)) {
                    return yield* unavailable('Deleted', captured.driverId);
                  }

                  const registry = yield* AtomRegistry.AtomRegistry;
                  const assertCurrent = () => {
                    const error = readGuard(registry.get(cache), start, registry.get(inputs), input, captured, libraryEpoch);

                    if (error) {
                      throw error;
                    }
                  };

                  const enter = yield* input.admit(force, assertCurrent);
                  const confirm = Effect.try({
                    try: enter,
                    catch: cause => (cause instanceof Error ? cause : unavailable('Invalidated', captured.driverId, cause)),
                  });

                  if (captured._tag === 'Libraries') {
                    const response = yield* service
                      .readLibrariesFresh({ id: captured.driverId })
                      .pipe(Effect.provideService(GraphQLRequestAdmission, { enter }));

                    yield* confirm;
                    const driverList = yield* Effect.try({
                      try: () => freezeDriverCatalogValue(response.driverList),
                      catch: cause => unavailable('InvalidPayload', captured.driverId, cause),
                    });

                    return Object.freeze({ _tag: 'Libraries', driverList } as const);
                  }

                  const selection = force ? captured.selection : missingSelection(start, captured);
                  const responseExit = yield* Effect.exit(
                    service
                      .readListFresh({ driverId: captured.driverId, ...selection })
                      .pipe(Effect.provideService(GraphQLRequestAdmission, { enter })),
                  );

                  if (Exit.isSuccess(responseExit) || (captured.driverId !== null && driverNotFound(responseExit.cause, captured.driverId))) {
                    yield* confirm;
                  }

                  const response = yield* responseExit;
                  const drivers = yield* Effect.try({
                    try: () => Object.freeze(response.drivers.map(immutableDriverCatalogPayload)),
                    catch: cause => unavailable('InvalidPayload', captured.driverId, cause),
                  });

                  return Object.freeze({ _tag: 'Drivers', drivers, selection } as const);
                }),
              );

              const published = yield* modifyCache(
                (current, latestInput): [Exit.Exit<DriverCatalogReceipt, DriverCatalogFailure>, DriverCatalogSnapshot] => {
                  const error = readGuard(current, start, latestInput, input, captured, libraryEpoch);

                  if (error) {
                    return [Exit.fail(error), current];
                  }

                  const status = requestState(current, key);

                  if (status.ticket !== requestTicket) {
                    return [Exit.fail(unavailable('Invalidated', captured.driverId)), current];
                  }

                  let next = current;

                  if (Exit.isSuccess(result)) {
                    if (result.value._tag === 'Libraries' && captured.driverId !== null) {
                      next = Object.freeze({
                        ...next,
                        libraries: HashMap.set(
                          next.libraries,
                          captured.driverId,
                          Object.freeze({ driverList: result.value.driverList, fresh: true }),
                        ),
                      });
                    } else if (result.value._tag === 'Drivers' && captured._tag === 'Drivers') {
                      let drivers = next.drivers;
                      let tombstones = next.tombstones;
                      const ids = new Set<string>();

                      for (const payload of result.value.drivers) {
                        if (HashMap.has(tombstones, payload.id)) {
                          next = clearLibrarySnapshot(next, payload.id);
                        }

                        drivers = HashMap.set(
                          drivers,
                          payload.id,
                          mergeDriverCatalogEntry(lookup(next.drivers, payload.id), payload, result.value.selection),
                        );

                        tombstones = HashMap.remove(tombstones, payload.id);
                        ids.add(payload.id);
                      }

                      const restored = HashMap.size(tombstones) !== HashMap.size(next.tombstones);

                      next = Object.freeze({ ...next, drivers, tombstones });

                      if (captured.driverId === null) {
                        const known = new Set([...HashMap.keys(next.drivers), ...HashMap.keys(next.libraries), ...next.membership.ids]);

                        for (const id of known) {
                          if (!ids.has(id)) {
                            next = removeDriver(next, id);
                          }
                        }

                        next = fence({
                          ...next,
                          membership: Object.freeze({ ids: Object.freeze([...ids]), complete: true, fresh: true }),
                        });
                      } else if (restored) {
                        next = fence(next);
                      }
                    }
                  } else if (
                    captured._tag === 'Drivers' &&
                    captured.driverId !== null &&
                    driverNotFound(result.cause, captured.driverId) &&
                    (HashMap.has(next.drivers, captured.driverId) ||
                      HashMap.has(next.libraries, captured.driverId) ||
                      next.membership.ids.includes(captured.driverId))
                  ) {
                    next = fence(removeDriver(next, captured.driverId));
                  }

                  const accepted: Exit.Exit<DriverCatalogReceipt, DriverCatalogFailure> = Exit.map(result, () => receipt(next, key));
                  next = Object.freeze({
                    ...next,
                    requests: HashMap.set(
                      next.requests,
                      key,
                      Object.freeze({
                        result: AsyncResult.fromExitWithPrevious(accepted, Option.some(status.result)),
                        settled: true,
                        ticket: requestTicket,
                      }),
                    ),
                  });

                  return [accepted, next];
                },
              );

              return yield* published;
            }).pipe(
              Effect.ensuring(
                Atom.update(cache, current => {
                  const status = lookup(current.requests, key);

                  if (
                    current.clearEpoch !== clearEpoch ||
                    (captured._tag === 'Libraries' && !driverCatalogLibraryEpochMatches(current, captured.driverId, libraryEpoch)) ||
                    !status?.result.waiting
                  ) {
                    return current;
                  }

                  return Object.freeze({
                    ...current,
                    requests: HashMap.set(current.requests, key, Object.freeze({ ...status, result: stopWaiting(status.result), settled: false })),
                  });
                }),
              ),
            ),
          );
        }),
      ),
    );
  };

  const invalidateDriver = (driverId: string) => Atom.update(cache, current => (active ? invalidateSnapshot(current, driverId) : current));
  const invalidateLibraries = (driverId: string) => Atom.update(cache, current => (active ? invalidateSnapshot(current, driverId, true) : current));
  const invalidateCatalog = Atom.update(cache, current => (active ? invalidateSnapshot(current, null) : current));
  const clearSnapshot = Atom.update(cache, current => emptyDriverCatalogSnapshot(current.revision + 1, current.clearEpoch + 1));
  const clearLibraries = (driverId?: string) => Atom.update(cache, current => (active ? clearLibrarySnapshot(current, driverId) : current));

  const captureWrite = (request: DriverCatalogWriteRequest) => {
    const selection = driverCatalogSelection(request.selection);
    const { intent, driverId } = request;

    return Atom.modify(cache, (current): [Exit.Exit<DriverCatalogWriteToken, DriverCatalogStateError>, DriverCatalogSnapshot] => {
      if (!active || (driverId === null && intent !== 'Create')) {
        return [Exit.fail(unavailable(!active ? 'Retired' : 'InvalidWrite', driverId)), current];
      }

      if (intent !== 'Create' && driverId !== null && HashMap.has(current.tombstones, driverId)) {
        return [Exit.fail(unavailable('Deleted', driverId)), current];
      }

      const token: DriverCatalogWriteToken = Object.freeze({
        sessionIncarnation,
        clearEpoch: current.clearEpoch,
        revision: current.revision,
        driverId,
        intent,
        selection,
      });

      tokens.add(token);

      return [Exit.succeed(token), current];
    }).pipe(Effect.flatMap(result => result));
  };

  const writeError = (current: DriverCatalogSnapshot, token: DriverCatalogWriteToken): DriverCatalogStateError | undefined => {
    if (!active) {
      return unavailable('Retired', token.driverId);
    }

    if (!tokens.has(token) || token.sessionIncarnation !== sessionIncarnation) {
      return unavailable('InvalidWrite', token.driverId);
    }

    if (token.clearEpoch !== current.clearEpoch) {
      return unavailable('Cleared', token.driverId);
    }

    return token.revision !== current.revision ? unavailable('SupersededWrite', token.driverId) : undefined;
  };

  const writeReceipt = (current: DriverCatalogSnapshot, driverId: string): DriverCatalogWriteReceipt =>
    Object.freeze({
      sessionIncarnation,
      driverId,
      clearEpoch: current.clearEpoch,
      revision: current.revision,
      synchronization: 'Pending',
    });

  const rejectSupersededWrite = (current: DriverCatalogSnapshot, token: DriverCatalogWriteToken): DriverCatalogSnapshot => {
    if (active && tokens.has(token) && token.sessionIncarnation === sessionIncarnation && token.clearEpoch === current.clearEpoch) {
      tokens.delete(token);

      return invalidateSnapshot(current, token.driverId);
    }

    return current;
  };

  const acceptDriver = (token: DriverCatalogWriteToken, driver: DatabaseDriver) =>
    Atom.modify(cache, (current): [Exit.Exit<DriverCatalogWriteReceipt, DriverCatalogFailure>, DriverCatalogSnapshot] => {
      const error = writeError(current, token);

      if (error) {
        return [Exit.fail(error), rejectSupersededWrite(current, token)];
      }

      if ((token.intent !== 'Create' && token.intent !== 'Update') || (token.driverId !== null && token.driverId !== driver.id)) {
        return [Exit.fail(unavailable('InvalidWrite', driver.id)), current];
      }

      if (token.intent !== 'Create' && HashMap.has(current.tombstones, driver.id)) {
        return [Exit.fail(unavailable('Deleted', driver.id)), current];
      }

      for (const [include, field] of driverCatalogGroups) {
        if (token.selection[include] && driver[field] === undefined) {
          tokens.delete(token);

          return [Exit.fail(new DriverCatalogIncompleteSelection({ driverId: driver.id, field })), invalidateSnapshot(current, driver.id)];
        }
      }

      let payload: DatabaseDriver;

      try {
        payload = immutableDriverCatalogPayload(driver);
      } catch (cause) {
        tokens.delete(token);

        return [Exit.fail(unavailable('InvalidPayload', driver.id, cause)), invalidateSnapshot(current, driver.id)];
      }

      const stale = invalidateSnapshot(current, driver.id);
      const invalidated = token.intent === 'Create' ? clearLibrarySnapshot(stale, driver.id) : stale;
      const previous = token.intent === 'Create' ? undefined : lookup(invalidated.drivers, driver.id);
      const next: DriverCatalogSnapshot = Object.freeze({
        ...invalidated,
        drivers: HashMap.set(invalidated.drivers, driver.id, mergeDriverCatalogEntry(previous, payload, token.selection)),
        tombstones: token.intent === 'Create' ? HashMap.remove(invalidated.tombstones, driver.id) : invalidated.tombstones,
        libraries: token.intent === 'Create' ? HashMap.remove(invalidated.libraries, driver.id) : invalidated.libraries,
        membership: Object.freeze({
          ...invalidated.membership,
          ids:
            token.intent === 'Create' && !invalidated.membership.ids.includes(driver.id)
              ? Object.freeze([...invalidated.membership.ids, driver.id])
              : invalidated.membership.ids,
        }),
      });

      tokens.delete(token);

      return [Exit.succeed(writeReceipt(next, driver.id)), next];
    }).pipe(Effect.flatMap(result => result));

  const acknowledgeDeletion = (token: DriverCatalogWriteToken) =>
    Atom.modify(cache, (current): [Exit.Exit<DriverCatalogWriteReceipt, DriverCatalogStateError>, DriverCatalogSnapshot] => {
      const error = writeError(current, token);

      if (error) {
        return [Exit.fail(error), rejectSupersededWrite(current, token)];
      }

      if (token.intent !== 'Delete' || token.driverId === null) {
        return [Exit.fail(unavailable('InvalidWrite', token.driverId)), current];
      }

      const next = fence(removeDriver(current, token.driverId));

      tokens.delete(token);

      return [Exit.succeed(writeReceipt(next, token.driverId)), next];
    }).pipe(Effect.flatMap(result => result));

  const acknowledgeInvalidation = (token: DriverCatalogWriteToken) =>
    Atom.modify(cache, (current): [Exit.Exit<DriverCatalogWriteReceipt, DriverCatalogStateError>, DriverCatalogSnapshot] => {
      const error = writeError(current, token);

      if (error) {
        return [Exit.fail(error), rejectSupersededWrite(current, token)];
      }

      if (token.intent !== 'Invalidate' || token.driverId === null) {
        return [Exit.fail(unavailable('InvalidWrite', token.driverId)), current];
      }

      const next = invalidateSnapshot(current, token.driverId);
      tokens.delete(token);

      return [Exit.succeed(writeReceipt(next, token.driverId)), next];
    }).pipe(Effect.flatMap(result => result));

  return Object.freeze({
    sessionIncarnation,
    inputs,
    snapshot,
    revision,
    clearRevision,
    driver,
    listedDrivers,
    libraries,
    query,
    retainQuery: (request: DriverCatalogListRequest) => retention(driverCatalogQueryKey(driverCatalogQuery(request))),
    libraryQuery,
    readSnapshot: (request: DriverCatalogListRequest = {}, expectedClearEpoch?: number) =>
      read(driverCatalogQuery(request), false, expectedClearEpoch),
    refreshSnapshot: (request: DriverCatalogListRequest = {}, expectedClearEpoch?: number) =>
      read(driverCatalogQuery(request), true, expectedClearEpoch),
    readLibraries: (driverId: string, expectedClearEpoch?: number, expectedLibraryEpoch?: DriverCatalogLibraryEpoch) =>
      read(driverLibrariesQuery(driverId), false, expectedClearEpoch, expectedLibraryEpoch),
    refreshLibraries: (driverId: string, expectedClearEpoch?: number, expectedLibraryEpoch?: DriverCatalogLibraryEpoch) =>
      read(driverLibrariesQuery(driverId), true, expectedClearEpoch, expectedLibraryEpoch),
    refreshAll: Effect.gen(function* refreshAllDrivers() {
      const clearEpoch = (yield* Atom.get(cache)).clearEpoch;
      yield* invalidateCatalog;

      return yield* read(driverCatalogQuery(), true, clearEpoch);
    }),
    invalidateDriver,
    invalidateLibraries,
    invalidateCatalog,
    clearSnapshot,
    clearLibraries,
    captureWrite,
    acceptDriver,
    acknowledgeDeletion,
    acknowledgeInvalidation,
    dispose: Effect.gen(function* retireDriverCatalogState() {
      active = false;
      yield* clearSnapshot;
      yield* Atom.set(inputs, null);
    }),
  });
}

export type DriverCatalogState = ReturnType<typeof createDriverCatalogState>;
