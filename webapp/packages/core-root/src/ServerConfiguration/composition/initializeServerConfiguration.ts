/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ServerConfigFragment } from '@cloudbeaver/core-sdk';
import { Effect, Layer, Option, type Scope } from 'effect';
import { AsyncResult, Atom, AtomRegistry } from 'effect/reactivity';

import type { EffectSessionWork } from '../../Effect/lifecycle/createScopedWork.js';
import { ServerConfiguration } from '../domain/ServerConfiguration.js';
import { createServerConfigurationState } from '../state/createServerConfigurationState.js';
import { serverConfigurationState } from '../state/serverConfigurationState.js';

export function initializeServerConfiguration(
  layer: Layer.Layer<ServerConfiguration>,
  work: EffectSessionWork,
  domain: Scope.Scope,
): Effect.Effect<void, never, AtomRegistry.AtomRegistry | Scope.Scope> {
  return Effect.gen(function* initializeConfigurationBindings() {
    const services = yield* Layer.buildWithScope(layer, domain);
    const configuration = yield* Effect.provideContext(ServerConfiguration, services);
    const state = createServerConfigurationState(Layer.succeed(ServerConfiguration, configuration), work);
    yield* Atom.set(serverConfigurationState, state);
    const registry = yield* AtomRegistry.AtomRegistry;
    const accepted = Atom.map(state.query, result => Option.getOrNull(AsyncResult.value(result)));
    yield* Effect.acquireRelease(
      Effect.sync(() =>
        registry.subscribe(
          accepted,
          value => {
            registry.set(state.display, value && (structuredClone(value) as unknown as ServerConfigFragment));
          },
          { immediate: true },
        ),
      ),
      unsubscribe => Effect.sync(unsubscribe),
    );
  });
}
