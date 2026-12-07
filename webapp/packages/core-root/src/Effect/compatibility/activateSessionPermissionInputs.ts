/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Option } from 'effect';
import { Atom } from 'effect/reactivity';

import type { SessionPermissionInputs } from '../state/SessionPermissionInputs.js';
import { sessionPermissionPresentation } from '../state/sessionPermissionPresentation.js';

export function activateSessionPermissionInputs(inputs: SessionPermissionInputs) {
  return Effect.gen(function* activatePermissionPresentationInputs() {
    const presentation = yield* Atom.get(sessionPermissionPresentation);

    if (!presentation) {
      return yield* Effect.die(new Error('Session permission bindings are not initialized'));
    }

    yield* Effect.acquireRelease(Atom.set(presentation.inputs, Option.some(inputs)), () =>
      Atom.update(presentation.inputs, current =>
        Option.isSome(current) && current.value === inputs ? Option.none<SessionPermissionInputs>() : current,
      ),
    );
  });
}
