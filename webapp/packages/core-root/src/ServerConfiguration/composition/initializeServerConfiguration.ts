/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Layer, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

import type { EffectSessionWork } from '../../Effect/lifecycle/createScopedWork.js';
import { ServerConfiguration } from '../domain/ServerConfiguration.js';
import { createServerConfigurationState } from '../state/createServerConfigurationState.js';
import { serverConfigurationState } from '../state/serverConfigurationState.js';

export function initializeServerConfiguration(layer: Layer.Layer<ServerConfiguration>, work: EffectSessionWork, domain: Scope.Scope) {
  return Effect.gen(function* initializeConfigurationBindings() {
    const services = yield* Layer.buildWithScope(layer, domain);
    const configuration = yield* Effect.provideContext(ServerConfiguration, services);
    const state = createServerConfigurationState(Layer.succeed(ServerConfiguration, configuration), work);
    yield* Atom.set(serverConfigurationState, state);
  });
}
