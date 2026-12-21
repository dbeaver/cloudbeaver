/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { Connection } from './ConnectionInfoResource.js';

export class ProjectConnectionInventoryInput extends Context.Service<ProjectConnectionInventoryInput, () => readonly Connection[]>()(
  'cloudbeaver/ProjectConnectionInventoryInput',
) {}

export class ProjectConnectionInventory extends Context.Service<ProjectConnectionInventory>()('cloudbeaver/ProjectConnectionInventory', {
  make: Effect.gen(function* makeProjectConnectionInventory() {
    const list = yield* ProjectConnectionInventoryInput;
    const read = Effect.sync(list);

    return { read, hasConnected: Effect.map(read, rows => rows.some(connection => connection.connected)) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
