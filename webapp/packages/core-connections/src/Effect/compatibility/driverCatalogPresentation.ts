/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Atom } from 'effect/reactivity';

export type DriverCatalogPresentation = {
  readonly clearEpoch: number;
  readonly drivers: ReadonlyMap<string, { readonly isNew: boolean; readonly timestamp: number }>;
};

export const driverCatalogPresentation = Atom.make<DriverCatalogPresentation>({ clearEpoch: -1, drivers: new Map() }).pipe(Atom.keepAlive);
