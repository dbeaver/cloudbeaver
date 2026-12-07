/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Semaphore } from 'effect';

import type { NavigationNodeRef } from './NavigationIdentity.js';

export class NavigationWriteLanes extends Context.Service<NavigationWriteLanes>()('cloudbeaver/NavigationWriteLanes', {
  make: Effect.sync(() => {
    const lanes = new Map<string, { readonly semaphore: Semaphore.Semaphore; users: number }>();

    return {
      withWrites: <A, E, R>(nodes: readonly NavigationNodeRef[], effect: Effect.Effect<A, E, R>) =>
        Effect.acquireUseRelease(
          Effect.sync(() => {
            const ids = [
              ...new Set(
                nodes.map(node => JSON.stringify([node.partition.sessionIncarnation, node.partition.projectId, node.partition.projectIncarnation])),
              ),
            ].sort();

            return ids.map(id => {
              let lane = lanes.get(id);

              if (!lane) {
                lane = { semaphore: Semaphore.makeUnsafe(1), users: 0 };
                lanes.set(id, lane);
              }

              lane.users++;

              return { id, lane };
            });
          }),
          entries => entries.reduceRight((effect, entry) => entry.lane.semaphore.withPermit(effect), effect),
          entries =>
            Effect.sync(() => {
              for (const { id, lane } of entries) {
                lane.users--;

                if (lane.users === 0) {
                  lanes.delete(id);
                }
              }
            }),
        ),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
