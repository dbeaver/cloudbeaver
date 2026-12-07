/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ProjectIncarnations } from '@cloudbeaver/core-projects';
import { Layer } from 'effect';

import { ConnectionIncarnations } from '../identity/ConnectionIncarnations.js';

export function projectConnectionIncarnationsLayer(sessionIncarnation: string) {
  return ConnectionIncarnations.layer.pipe(Layer.provideMerge(ProjectIncarnations.layer(sessionIncarnation)));
}
