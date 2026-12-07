/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavigationBindings } from '@cloudbeaver/core-navigation-tree';
import type { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import type { ResourceManager } from '../domain/ResourceManager.js';
import type { ResourceManagerInventory, ResourceManagerRoot } from '../domain/ResourceManagerInventory.js';

export type ResourceManagerBindings = {
  readonly resourceManager: ResourceManager['Service'];
  readonly navigation: NavigationBindings;
  readonly inventory: ResourceManagerInventory;
  readonly readRoot: Effect.Effect<ResourceManagerRoot, unknown>;
};

export const resourceManagerBindings = Atom.make<ResourceManagerBindings | null>(null).pipe(Atom.keepAlive);
