/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Executor } from '@cloudbeaver/core-executor';

export class AdministrationScreenEvents extends Context.Service<AdministrationScreenEvents>()('cloudbeaver/AdministrationScreenEvents', {
  make: Effect.acquireRelease(
    Effect.sync(() => ({ activationEvent: new Executor<boolean>(), ensurePermissions: new Executor() })),
    ({ activationEvent, ensurePermissions }) =>
      Effect.sync(() => {
        for (const event of [activationEvent, ensurePermissions]) {
          event.handlers.length = 0;
          event.postHandlers.length = 0;
          event.collections.length = 0;
          event.chain.length = 0;
          event.contextCreators.clear();
          event.setInitialDataGetter(null);
        }
      }),
  ),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
