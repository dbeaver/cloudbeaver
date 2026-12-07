/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Effect } from 'effect';

import type { DriverCatalogStateError } from './errors/DriverCatalogStateError.js';

export type DriverCatalogInputs = {
  readonly admit: (refresh?: boolean, assertCurrent?: () => void) => Effect.Effect<() => void, DriverCatalogStateError | Error>;
};
