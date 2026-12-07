/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { DatabaseDriver, type getDriverLibraries } from '@cloudbeaver/core-sdk/effect/connections';
import { type Context, type Effect, HashMap, Option, Schema } from 'effect';
import type { AsyncResult } from 'effect/reactivity';

import type { DriverCatalog, DriverCatalogListRequest, DriverCatalogSelection } from '../domain/DriverCatalog.js';
import type { DriverCatalogStateError } from './errors/DriverCatalogStateError.js';

type DriverCatalogService = Context.Service.Shape<typeof DriverCatalog>;

export type DriverCatalogFailure = Effect.Error<ReturnType<DriverCatalogService[keyof DriverCatalogService]>> | DriverCatalogStateError | Error;

export const driverCatalogGroups = [
  ['includeDriverParameters', 'driverParameters'],
  ['includeDriverProperties', 'driverProperties'],
  ['includeMainProperties', 'mainProperties'],
  ['includeProviderProperties', 'providerProperties'],
] as const;

export type DriverCatalogGroup = (typeof driverCatalogGroups)[number][1];

export type DriverCatalogField = {
  readonly complete: boolean;
  readonly fresh: boolean;
};

export type DriverCatalogEntry = {
  readonly payload: DatabaseDriver;
  readonly fields: Readonly<Record<'base' | DriverCatalogGroup, DriverCatalogField>>;
};

export type DriverCatalogLibraryRows = getDriverLibraries.Result['driverList'];

export type DriverCatalogLibraries = {
  readonly driverList: DriverCatalogLibraryRows;
  readonly fresh: boolean;
};

export type DriverCatalogLibraryEpoch = {
  readonly all: number;
  readonly driver: number;
};

export type DriverCatalogQuery =
  | { readonly _tag: 'Drivers'; readonly driverId: string | null; readonly selection: DriverCatalogSelection }
  | { readonly _tag: 'Libraries'; readonly driverId: string };

export type DriverRowsQuery = Extract<DriverCatalogQuery, { _tag: 'Drivers' }>;

export type DriverCatalogReceipt = {
  readonly sessionIncarnation: string;
  readonly clearEpoch: number;
  readonly revision: number;
  readonly key: string;
};

export type DriverCatalogRequestState = {
  readonly result: AsyncResult.AsyncResult<DriverCatalogReceipt, DriverCatalogFailure>;
  readonly settled: boolean;
  readonly ticket: number;
};

export type DriverCatalogSnapshot = {
  readonly drivers: HashMap.HashMap<string, DriverCatalogEntry>;
  readonly libraries: HashMap.HashMap<string, DriverCatalogLibraries>;
  readonly libraryClearEpoch: number;
  readonly libraryClearEpochs: HashMap.HashMap<string, number>;
  readonly membership: {
    readonly ids: readonly string[];
    readonly complete: boolean;
    readonly fresh: boolean;
  };
  readonly tombstones: HashMap.HashMap<string, number>;
  readonly requests: HashMap.HashMap<string, DriverCatalogRequestState>;
  readonly revision: number;
  readonly clearEpoch: number;
};

export type DriverCatalogWriteRequest = {
  readonly intent: 'Create' | 'Update' | 'Delete' | 'Invalidate';
  readonly driverId: string | null;
  readonly selection?: Partial<DriverCatalogSelection>;
};

export type DriverCatalogWriteToken = {
  readonly sessionIncarnation: string;
  readonly clearEpoch: number;
  readonly revision: number;
  readonly intent: DriverCatalogWriteRequest['intent'];
  readonly driverId: string | null;
  readonly selection: DriverCatalogSelection;
};

export type DriverCatalogWriteReceipt = {
  readonly driverId: string;
  readonly sessionIncarnation: string;
  readonly clearEpoch: number;
  readonly revision: number;
  readonly synchronization: 'Pending';
};

export function driverCatalogSelection(request: Partial<DriverCatalogSelection> = {}): DriverCatalogSelection {
  return Object.freeze({
    includeDriverParameters: request.includeDriverParameters ?? false,
    includeDriverProperties: request.includeDriverProperties ?? false,
    includeMainProperties: request.includeMainProperties ?? false,
    includeProviderProperties: request.includeProviderProperties ?? false,
  });
}

export function driverCatalogQuery(request: DriverCatalogListRequest = {}): DriverRowsQuery {
  return Object.freeze({ _tag: 'Drivers', driverId: request.driverId ?? null, selection: driverCatalogSelection(request) });
}

export function driverLibrariesQuery(driverId: string): Extract<DriverCatalogQuery, { _tag: 'Libraries' }> {
  return Object.freeze({ _tag: 'Libraries', driverId });
}

export function driverCatalogQueryKey(query: DriverCatalogQuery): string {
  return query._tag === 'Libraries'
    ? JSON.stringify(['Libraries', query.driverId])
    : JSON.stringify(['Drivers', query.driverId, ...driverCatalogGroups.map(([include]) => query.selection[include])]);
}

export function driverRowsQueryFromKey(key: string): DriverRowsQuery {
  const [, driverId, includeDriverParameters, includeDriverProperties, includeMainProperties, includeProviderProperties] = JSON.parse(key) as [
    'Drivers',
    string | null,
    boolean,
    boolean,
    boolean,
    boolean,
  ];

  return driverCatalogQuery({ driverId, includeDriverParameters, includeDriverProperties, includeMainProperties, includeProviderProperties });
}

export function emptyDriverCatalogSnapshot(revision = 0, clearEpoch = 0): DriverCatalogSnapshot {
  return Object.freeze({
    drivers: HashMap.empty<string, DriverCatalogEntry>(),
    libraries: HashMap.empty<string, DriverCatalogLibraries>(),
    libraryClearEpoch: 0,
    libraryClearEpochs: HashMap.empty<string, number>(),
    membership: Object.freeze({ ids: Object.freeze([]), complete: false, fresh: false }),
    tombstones: HashMap.empty<string, number>(),
    requests: HashMap.empty<string, DriverCatalogRequestState>(),
    revision,
    clearEpoch,
  });
}

export function driverCatalogLibraryEpoch(snapshot: DriverCatalogSnapshot, driverId: string): DriverCatalogLibraryEpoch {
  return Object.freeze({
    all: snapshot.libraryClearEpoch,
    driver: HashMap.get(snapshot.libraryClearEpochs, driverId).pipe(Option.getOrElse(() => 0)),
  });
}

export function driverCatalogLibraryEpochMatches(
  snapshot: DriverCatalogSnapshot,
  driverId: string,
  expected: DriverCatalogLibraryEpoch | undefined,
): boolean {
  return (
    expected !== undefined &&
    expected.all === snapshot.libraryClearEpoch &&
    expected.driver === HashMap.get(snapshot.libraryClearEpochs, driverId).pipe(Option.getOrElse(() => 0))
  );
}

export function freezeDriverCatalogValue<A>(value: A): A {
  const cloned = structuredClone(value);
  const seen = new WeakSet<object>();
  const freeze = (item: unknown): void => {
    if (item === null || typeof item !== 'object' || seen.has(item)) {
      return;
    }

    seen.add(item);

    for (const key of Reflect.ownKeys(item)) {
      freeze(Reflect.get(item, key));
    }

    Object.freeze(item);
  };

  freeze(cloned);

  return cloned;
}

export function immutableDriverCatalogPayload(driver: DatabaseDriver): DatabaseDriver {
  return freezeDriverCatalogValue(Schema.decodeUnknownSync(DatabaseDriver)(driver));
}

const freshField: DriverCatalogField = Object.freeze({ complete: true, fresh: true });
const absentField: DriverCatalogField = Object.freeze({ complete: false, fresh: false });

export function mergeDriverCatalogEntry(
  previous: DriverCatalogEntry | undefined,
  driver: DatabaseDriver,
  selection: DriverCatalogSelection,
): DriverCatalogEntry {
  const { mainProperties, providerProperties, driverProperties, driverParameters, ...base } = driver;
  let payload: DatabaseDriver = {
    ...previous?.payload,
    ...base,
  };

  if (selection.includeMainProperties) {
    payload = { ...payload, mainProperties };
  }

  if (selection.includeProviderProperties) {
    payload = { ...payload, providerProperties };
  }

  if (selection.includeDriverProperties) {
    payload = { ...payload, driverProperties };
  }

  if (selection.includeDriverParameters) {
    payload = { ...payload, driverParameters };
  }

  return Object.freeze({
    payload: Object.freeze(payload),
    fields: Object.freeze({
      base: freshField,
      mainProperties: selection.includeMainProperties ? freshField : (previous?.fields.mainProperties ?? absentField),
      providerProperties: selection.includeProviderProperties ? freshField : (previous?.fields.providerProperties ?? absentField),
      driverProperties: selection.includeDriverProperties ? freshField : (previous?.fields.driverProperties ?? absentField),
      driverParameters: selection.includeDriverParameters ? freshField : (previous?.fields.driverParameters ?? absentField),
    }),
  });
}

export function staleDriverCatalogEntry(entry: DriverCatalogEntry): DriverCatalogEntry {
  return Object.freeze({
    ...entry,
    fields: Object.freeze({
      base: Object.freeze({ ...entry.fields.base, fresh: false }),
      mainProperties: Object.freeze({ ...entry.fields.mainProperties, fresh: false }),
      providerProperties: Object.freeze({ ...entry.fields.providerProperties, fresh: false }),
      driverProperties: Object.freeze({ ...entry.fields.driverProperties, fresh: false }),
      driverParameters: Object.freeze({ ...entry.fields.driverParameters, fresh: false }),
    }),
  });
}

export function driverCatalogEntryFresh(entry: DriverCatalogEntry | undefined, selection: DriverCatalogSelection): boolean {
  return (
    entry !== undefined &&
    entry.fields.base.complete &&
    entry.fields.base.fresh &&
    driverCatalogGroups.every(([include, field]) => !selection[include] || (entry.fields[field].complete && entry.fields[field].fresh))
  );
}
