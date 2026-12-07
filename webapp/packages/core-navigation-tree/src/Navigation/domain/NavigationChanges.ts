/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { NavigationCommandImpact } from './NavigationCommandImpact.js';

export class NavigationChanges extends Context.Service<NavigationChanges>()('cloudbeaver/NavigationChanges', {
  make: (publish: (impact: NavigationCommandImpact) => Effect.Effect<void>) => Effect.succeed({ publish }),
}) {
  static layer(publish: (impact: NavigationCommandImpact) => Effect.Effect<void>) {
    return Layer.effect(this, this.make(publish));
  }
}
