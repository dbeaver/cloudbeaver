/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect } from 'effect';
import { Atom, type AtomRegistry } from 'effect/reactivity';

const pendingWrites = Atom.make(0).pipe(Atom.keepAlive);
export const navigationWritePending = Atom.map(pendingWrites, count => count > 0);

export function trackNavigationWrite<A, E, R>(write: Effect.Effect<A, E, R>): Effect.Effect<A, E, R | AtomRegistry.AtomRegistry> {
  return Effect.acquireUseRelease(
    Atom.update(pendingWrites, count => count + 1),
    () => write,
    () => Atom.update(pendingWrites, count => count - 1),
  );
}
