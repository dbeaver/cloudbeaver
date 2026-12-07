/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Cause, Effect, Scope } from 'effect';
import { Atom, type AtomRegistry } from 'effect/reactivity';

import type { IdentityActivationInvalid, IdentityCompatibilitySources } from '../identity/IdentityActivation.js';
import type { prepareProjectConnectionIdentity } from '../identity/activateProjectConnectionIdentity.js';

type IdentityActivationBindings = {
  readonly prepare: (
    sources: IdentityCompatibilitySources,
    isCurrent: () => boolean,
    onFailure: (cause: Cause.Cause<unknown>) => void,
    onReconciled: () => void,
  ) => Effect.Effect<
    Effect.Success<ReturnType<typeof prepareProjectConnectionIdentity>>,
    IdentityActivationInvalid,
    Scope.Scope | AtomRegistry.AtomRegistry
  >;
};

export const identityActivationBindings = Atom.make<IdentityActivationBindings | null>(null).pipe(Atom.keepAlive);
