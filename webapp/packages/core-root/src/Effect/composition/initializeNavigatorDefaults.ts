/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Layer, type Scope } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';

import { serverConfigurationState } from '../../ServerConfiguration/state/serverConfigurationState.js';
import { ServerNavigatorDefaults } from '../domain/ServerNavigatorDefaults.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import { NavigatorDefaultsState } from '../state/NavigatorDefaultsState.js';
import { navigatorDefaultsState } from '../state/navigatorDefaultsBinding.js';

export function initializeNavigatorDefaults(layer: Layer.Layer<ServerNavigatorDefaults>, work: EffectSessionWork, domain: Scope.Scope) {
  return Effect.gen(function* initializeNavigatorDefaultsBindings() {
    const configuration = yield* Atom.get(serverConfigurationState);

    if (!configuration) {
      return yield* Effect.die(new Error('Server configuration bindings are not initialized'));
    }

    const services = yield* Layer.buildWithScope(layer, domain);
    const service = yield* Effect.provideContext(ServerNavigatorDefaults, services);
    const state = new NavigatorDefaultsState(service, configuration, work);
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* disposeNavigatorDefaultsBindings() {
        yield* state.dispose;

        if ((yield* Atom.get(navigatorDefaultsState)) === state) {
          yield* Atom.set(navigatorDefaultsState, null);
        }
      }),
    );

    yield* Atom.set(navigatorDefaultsState, state);
    const registry = yield* AtomRegistry.AtomRegistry;
    const changed = () => Effect.runSync(Effect.provideService(state.configurationChanged(), AtomRegistry.AtomRegistry, registry));
    yield* Effect.acquireRelease(
      Effect.sync(() => registry.subscribe(configuration.revision, changed)),
      unsubscribe => Effect.sync(unsubscribe),
    );

    yield* Effect.acquireRelease(
      Effect.sync(() => registry.subscribe(configuration.query, changed)),
      unsubscribe => Effect.sync(unsubscribe),
    );

    changed();

    return state;
  });
}
