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
import { ServerLicense } from '../domain/ServerLicense.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import { createServerLicenseState } from '../state/createServerLicenseState.js';
import { serverLicenseState } from '../state/serverLicenseState.js';

export function initializeServerLicense(layer: Layer.Layer<ServerLicense>, work: EffectSessionWork, domain: Scope.Scope) {
  return Effect.gen(function* initializeServerLicenseBindings() {
    const configuration = yield* Atom.get(serverConfigurationState);

    if (!configuration) {
      return yield* Effect.die(new Error('Server configuration bindings are not initialized'));
    }

    const services = yield* Layer.buildWithScope(layer, domain);
    const service = yield* Effect.provideContext(ServerLicense, services);
    const state = createServerLicenseState(service, configuration, work);
    const registry = yield* AtomRegistry.AtomRegistry;
    yield* Atom.set(serverLicenseState, state);

    const unsubscribe = registry.subscribe(configuration.revision, () => {
      Effect.runSync(Effect.provideService(state.invalidate, AtomRegistry.AtomRegistry, registry));
    });

    yield* Effect.addFinalizer(() =>
      Effect.gen(function* disposeServerLicenseBindings() {
        unsubscribe();
        yield* state.dispose;

        if ((yield* Atom.get(serverLicenseState)) === state) {
          yield* Atom.set(serverLicenseState, null);
        }
      }),
    );

    return state;
  });
}
