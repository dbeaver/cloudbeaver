/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Effect, HashMap, type Scope } from 'effect';

import { driverCatalogState } from './driverCatalogState.js';

export function observeRemovedDrivers(
  session: EffectSession,
  onRemove: (ids: ReadonlySet<string>) => void,
): Effect.Effect<never, never, Scope.Scope> {
  const { registry } = session;
  const catalog = registry.get(driverCatalogState);

  if (!catalog) {
    return Effect.never;
  }

  let previous = registry.get(catalog.snapshot);

  return Effect.acquireRelease(
    Effect.sync(() =>
      registry.subscribe(
        catalog.snapshot,
        next => {
          const before = previous;
          previous = next;

          if (!session.active || registry.get(driverCatalogState) !== catalog || next.clearEpoch !== before.clearEpoch || next === before) {
            return;
          }

          const removed = new Set<string>();

          if (next.drivers !== before.drivers) {
            for (const id of HashMap.keys(before.drivers)) {
              if (!HashMap.has(next.drivers, id)) {
                removed.add(id);
              }
            }
          }

          if (next.tombstones !== before.tombstones) {
            for (const id of HashMap.keys(next.tombstones)) {
              if (!HashMap.has(before.tombstones, id)) {
                removed.add(id);
              }
            }
          }

          if (removed.size) {
            onRemove(removed);
          }
        },
        { immediate: true },
      ),
    ),
    unsubscribe => Effect.sync(unsubscribe),
  ).pipe(Effect.andThen(Effect.never));
}
