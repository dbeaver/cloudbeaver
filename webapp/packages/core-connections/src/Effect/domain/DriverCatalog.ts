/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DatabaseDriver, driverList, getDriverLibraries } from '@cloudbeaver/core-sdk/effect/connections';
import { Context, Effect, Layer } from 'effect';

import { DriverCatalogApi } from '../api/DriverCatalogApi.js';
import { DriverCatalogIncompleteSelection } from './errors/DriverCatalogIncompleteSelection.js';
import { DriverCatalogNotFound } from './errors/DriverCatalogNotFound.js';

export { DriverCatalogIncompleteSelection } from './errors/DriverCatalogIncompleteSelection.js';
export { DriverCatalogNotFound } from './errors/DriverCatalogNotFound.js';

export type DriverCatalogSelection = Readonly<Omit<driverList.Variables, 'driverId'>>;
export type DriverCatalogListRequest = Readonly<Pick<driverList.Variables, 'driverId'> & Partial<DriverCatalogSelection>>;

function captureSelection(request: DriverCatalogListRequest): DriverCatalogSelection {
  return Object.freeze({
    includeDriverParameters: request.includeDriverParameters ?? false,
    includeDriverProperties: request.includeDriverProperties ?? false,
    includeMainProperties: request.includeMainProperties ?? false,
    includeProviderProperties: request.includeProviderProperties ?? false,
  });
}

function requireSelection(driver: DatabaseDriver, selection: DriverCatalogSelection) {
  for (const [include, field] of [
    ['includeDriverParameters', 'driverParameters'],
    ['includeDriverProperties', 'driverProperties'],
    ['includeMainProperties', 'mainProperties'],
    ['includeProviderProperties', 'providerProperties'],
  ] as const) {
    if (selection[include] && driver[field] === undefined) {
      return Effect.fail(new DriverCatalogIncompleteSelection({ driverId: driver.id, field }));
    }
  }

  return Effect.void;
}

export class DriverCatalog extends Context.Service<DriverCatalog>()('cloudbeaver/DriverCatalog', {
  make: Effect.gen(function* makeDriverCatalog() {
    const api = yield* DriverCatalogApi;

    return {
      readListFresh: (request: DriverCatalogListRequest = {}) =>
        Effect.gen(function* readDriverListFresh() {
          const { driverId } = request;
          const selection = captureSelection(request);
          const { drivers } = yield* api.driverList({ driverId, ...selection });

          if (driverId !== undefined && driverId !== null && !drivers.some(driver => driver.id === driverId)) {
            return yield* new DriverCatalogNotFound({ driverId });
          }

          yield* Effect.forEach(drivers, driver => requireSelection(driver, selection), { discard: true });

          return Object.freeze({ driverId, selection, drivers });
        }),
      readLibrariesFresh: (variables: getDriverLibraries.Variables) =>
        Effect.gen(function* readDriverLibrariesFresh() {
          const { id } = variables;
          const { driverList } = yield* api.getDriverLibraries({ id });

          if (driverList.length === 0) {
            return yield* new DriverCatalogNotFound({ driverId: id });
          }

          return Object.freeze({ driverId: id, driverList });
        }),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
