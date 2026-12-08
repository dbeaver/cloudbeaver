/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Layer } from 'effect';

export const versionUpdateTab = {
  key: 'version-update',
  name: 'plugin_version_update_administration_tab_title',
  order: 3,
} as const;

export function versionUpdateTabLayer(project: (tab: typeof versionUpdateTab) => () => void): Layer.Layer<never> {
  return Layer.effectDiscard(
    Effect.acquireRelease(
      Effect.sync(() => project(versionUpdateTab)),
      release => Effect.sync(release),
    ),
  );
}
