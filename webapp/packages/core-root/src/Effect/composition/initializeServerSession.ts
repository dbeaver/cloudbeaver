/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Layer, type Scope } from 'effect';
import { Atom } from 'effect/reactivity';

import { ServerSession } from '../domain/ServerSession.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';
import { createServerSessionState } from '../state/createServerSessionState.js';
import { serverSessionState } from '../state/serverSessionState.js';
import { sessionPermissionPresentation } from '../state/sessionPermissionPresentation.js';
import { createSessionPermissionPresentation } from './createSessionPermissionPresentation.js';

export function initializeServerSession(layer: Layer.Layer<ServerSession>, work: EffectSessionWork, domain: Scope.Scope) {
  return Effect.gen(function* initializeServerSessionBindings() {
    const services = yield* Layer.buildWithScope(layer, domain);
    const service = yield* Effect.provideContext(ServerSession, services);
    const state = createServerSessionState(service, work);
    const presentation = createSessionPermissionPresentation(state, work);
    yield* Atom.set(serverSessionState, state);
    yield* Atom.set(sessionPermissionPresentation, presentation);
    yield* Effect.addFinalizer(() =>
      Effect.gen(function* disposePermissionPresentation() {
        presentation.dispose();
        yield* Atom.set(sessionPermissionPresentation, null);
      }),
    );

    yield* Effect.addFinalizer(() => Atom.set(serverSessionState, null));
  });
}
