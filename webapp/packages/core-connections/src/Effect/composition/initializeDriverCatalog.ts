/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSessionWork } from '@cloudbeaver/core-root/Effect/lifecycle/createScopedWork.js';
import { Effect, Layer, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

import { DriverCatalog } from '../domain/DriverCatalog.js';
import { createDriverCatalogState } from '../state/createDriverCatalogState.js';
import { driverCatalogState } from '../state/driverCatalogState.js';

export function initializeDriverCatalog(layer: Layer.Layer<DriverCatalog>, work: EffectSessionWork, domain: Scope.Scope, sessionIncarnation: string) {
  return Effect.gen(function* initializeDriverCatalogBindings() {
    const services = yield* Layer.buildWithScope(layer, domain);
    const service = yield* Effect.provideContext(DriverCatalog, services);
    const state = createDriverCatalogState(service, work, sessionIncarnation);
    yield* Atom.set(driverCatalogState, state);
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* disposeDriverCatalogBindings() {
        yield* state.dispose;
        yield* Atom.update(driverCatalogState, current => (current === state ? null : current));
      }),
    );

    return state;
  });
}
