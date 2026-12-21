/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { type NavigationInvalidation, type NavigationNodeRef } from '@cloudbeaver/core-navigation-tree';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { Effect } from 'effect';

import type { ResourceManager } from '../domain/ResourceManager.js';
import type { ResourceManagerInventory, ResourceManagerRoot } from '../domain/ResourceManagerInventory.js';
import type { ResourceManagerPublication } from '../domain/ResourceManagerPublication.js';
import { getRmResourcePath } from '../domain/resourceManagerPaths.js';
import { captureResourceManager, type CapturedResourceManager } from '../session/captureResourceManager.js';
export type { CapturedResourceManager } from '../session/captureResourceManager.js';
export { ResourceManagerEventSuperseded } from '../session/captureResourceManager.js';

export type ResourceManagerEventKind = 'Created' | 'Updated' | 'Deleted';

export type CapturedResourceManagerEvent = ResourceManagerPublication & {
  readonly node: NavigationNodeRef;
  readonly parent: NavigationNodeRef;
  readonly service: ResourceManager['Service'];
  readonly inventory: ResourceManagerInventory;
  readonly readRoot: Effect.Effect<ResourceManagerRoot, unknown>;
  readonly run: <A, E>(effect: Effect.Effect<A, E>) => Promise<A>;
  readonly work: <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<A, E>;
};

@injectable(() => [EffectCompatibilityBootstrap])
export class ResourceManagerEventIngress {
  constructor(private readonly runtime: EffectCompatibilityBootstrap) {}

  captureResources(
    paths: readonly { readonly projectId: string; readonly path: string }[],
    creatable: readonly number[] = [],
  ): CapturedResourceManager {
    const application = this.runtime.application;
    const target = application.current;

    return captureResourceManager(target, paths, creatable, () => !application.isDisposed && application.current === target);
  }

  capture(projectId: string, resourcePath: string, kind: ResourceManagerEventKind): CapturedResourceManagerEvent {
    const { origin, service, inventory, readRoot, run, work } = this.captureResources(
      [{ projectId, path: resourcePath }],
      kind !== 'Updated' ? [0] : [],
    );

    const node = origin.nodes[0]!;
    const parent = origin.parents[0]!;
    let impact: NavigationInvalidation;

    switch (kind) {
      case 'Created':
        impact = { _tag: 'Created', node, parent };
        break;
      case 'Deleted':
        impact = { _tag: 'Remove', node };
        break;
      case 'Updated':
        impact = { _tag: 'Subtree', node };
        break;
    }

    try {
      const key = getRmResourcePath(projectId, resourcePath);

      if (kind === 'Deleted') {
        inventory.holdDeletedDisplay(key);
      } else if (kind === 'Created') {
        inventory.retireDisplay(key);
      }

      origin.impact([impact, { _tag: 'Parent', parent }], kind !== 'Updated');
    } catch (error) {
      origin.release();
      throw error;
    }

    return Object.assign(origin, { node, parent, service, inventory, readRoot, run, work });
  }
}
