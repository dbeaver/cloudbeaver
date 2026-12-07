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

import { ProjectDirectory } from '../domain/ProjectDirectory.js';
import { createProjectDirectoryState } from '../state/createProjectDirectoryState.js';
import { projectDirectoryState } from '../state/projectDirectoryState.js';

export function initializeProjectDirectory(
  layer: Layer.Layer<ProjectDirectory>,
  work: EffectSessionWork,
  domain: Scope.Scope,
  sessionIncarnation: string,
) {
  return Effect.gen(function* initializeProjectDirectoryBindings() {
    const services = yield* Layer.buildWithScope(layer, domain);
    const service = yield* Effect.provideContext(ProjectDirectory, services);
    const state = createProjectDirectoryState(service, work, sessionIncarnation);
    yield* Atom.set(projectDirectoryState, state);
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* disposeProjectDirectoryBindings() {
        yield* state.dispose;
        yield* Atom.update(projectDirectoryState, current => (current === state ? null : current));
      }),
    );

    return state;
  });
}
