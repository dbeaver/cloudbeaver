/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Effect } from 'effect';

import type { ProjectSnapshotUnavailable } from './errors/ProjectSnapshotUnavailable.js';

export type ProjectDirectoryInputs = {
  readonly admit: Effect.Effect<void, ProjectSnapshotUnavailable | Error>;
};
