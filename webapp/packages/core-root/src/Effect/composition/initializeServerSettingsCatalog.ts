/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Layer, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

import { ServerSettingsCatalog } from '../domain/ServerSettingsCatalog.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import { ServerSettingsCatalogState } from '../state/SettingsCatalogState.js';
import { serverSettingsCatalogState } from '../state/settingsCatalogBinding.js';

export function initializeServerSettingsCatalog(layer: Layer.Layer<ServerSettingsCatalog>, work: EffectSessionWork, domain: Scope.Scope) {
  return Effect.gen(function* initializeSettingsCatalog() {
    const services = yield* Layer.buildWithScope(layer, domain);
    const service = yield* Effect.provideContext(ServerSettingsCatalog, services);
    const state = new ServerSettingsCatalogState(service, work);
    yield* Atom.set(serverSettingsCatalogState, state);
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* disposeSettingsCatalog() {
        yield* state.dispose;
        yield* Atom.update(serverSettingsCatalogState, current => (current === state ? null : current));
      }),
    );

    return state;
  });
}
