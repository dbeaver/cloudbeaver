/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ICachedResourceMetadata, ResourceKey, ResourceUseTracker } from '@cloudbeaver/core-resource';
import { Effect } from 'effect';

export function activateResourceUseLease<TKey, TMetadata extends ICachedResourceMetadata>(
  tracker: ResourceUseTracker<TKey, TMetadata>,
  key: ResourceKey<TKey>,
  isCurrent: () => boolean,
) {
  return Effect.acquireRelease(
    Effect.sync(() => {
      let active = true;
      let restoring = false;
      let lease: string | undefined;
      const restore = () => {
        if (!active || !isCurrent() || restoring || (lease !== undefined && tracker.hasUseId(lease))) {
          return;
        }

        restoring = true;

        try {
          lease = tracker.use(key);
        } finally {
          restoring = false;
        }
      };

      const release = () => {
        active = false;
        tracker.onUse.removeHandler(restore);

        if (lease !== undefined && tracker.hasUseId(lease)) {
          tracker.free(key, lease);
        }
      };

      try {
        tracker.onUse.addHandler(restore);
        restore();
      } catch (error) {
        release();
        throw error;
      }

      return release;
    }),
    release => Effect.sync(release),
  );
}
