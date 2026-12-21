/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { navigationBindings, navigationNode, type NavigationNodeRef } from '@cloudbeaver/core-navigation-tree';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { getPathParent } from '@cloudbeaver/core-utils';
import { Data, Effect } from 'effect';

import type { ResourceManager } from '../domain/ResourceManager.js';
import type { ResourceManagerInventory, ResourceManagerRoot } from '../domain/ResourceManagerInventory.js';
import type { ResourceManagerPublication } from '../domain/ResourceManagerPublication.js';
import { resourceManagerNavigationUri } from '../domain/resourceManagerNavigationUri.js';
import { resourceManagerBindings } from './resourceManagerBindings.js';

export type CapturedResourceManager = {
  readonly origin: ResourceManagerPublication;
  readonly service: ResourceManager['Service'];
  readonly inventory: ResourceManagerInventory;
  readonly readRoot: Effect.Effect<ResourceManagerRoot, unknown>;
  readonly run: <A, E>(effect: Effect.Effect<A, E>) => Promise<A>;
  readonly work: <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<A, E>;
};

export class ResourceManagerEventSuperseded extends Data.TaggedError('ResourceManagerEventSuperseded')<{
  readonly projectId: string;
  readonly incarnation: string | null;
}> {}

export function captureResourceManager(
  target: EffectSession | undefined,
  paths: readonly { readonly projectId: string; readonly path: string }[],
  creatable: readonly number[],
  ownerCurrent: () => boolean,
): CapturedResourceManager {
  paths = Object.freeze(paths.map(path => Object.freeze({ projectId: path.projectId, path: path.path })));
  const binding = target?.active && ownerCurrent() ? target.registry.get(resourceManagerBindings) : null;
  const navigation = binding?.navigation;
  const superseded = () => new ResourceManagerEventSuperseded({ projectId: paths[0]?.projectId ?? '', incarnation: target?.incarnation ?? null });

  if (!target || !binding || !navigation || target.registry.get(navigationBindings) !== navigation) {
    throw superseded();
  }

  const partitions = paths.map(path => navigation.projectPartition(path.projectId));
  const inventoryCurrent = binding.inventory.capture();
  const nodes: NavigationNodeRef[] = [];
  const parents: NavigationNodeRef[] = [];

  for (const [index, path] of paths.entries()) {
    const partition = partitions[index];

    if (!partition || partition.sessionIncarnation !== target.incarnation) {
      throw superseded();
    }

    nodes.push(navigationNode(partition, resourceManagerNavigationUri(path.projectId, path.path)));
    parents.push(navigationNode(partition, resourceManagerNavigationUri(path.projectId, getPathParent(path.path))));
  }

  const sessionCurrent = () =>
    target.active &&
    ownerCurrent() &&
    target.registry.get(resourceManagerBindings) === binding &&
    target.registry.get(navigationBindings) === navigation &&
    inventoryCurrent();

  const identityCurrent = (refs: readonly NavigationNodeRef[]) =>
    sessionCurrent() &&
    refs.every(
      ({ partition }) =>
        partition.projectId !== null && navigation.projectPartition(partition.projectId)?.projectIncarnation === partition.projectIncarnation,
    );

  const partitionsCurrent = () => identityCurrent(nodes);

  const origin = binding.resourceManager.capture(
    target.incarnation,
    Object.freeze(nodes),
    Object.freeze(parents),
    partitionsCurrent,
    creatable,
    identityCurrent,
  );

  origin.assertCurrent();

  return {
    origin,
    service: binding.resourceManager,
    inventory: binding.inventory,
    readRoot: binding.readRoot,
    work: effect => target.run(effect),
    run: <A, E>(effect: Effect.Effect<A, E>) =>
      Effect.runPromise(
        target.run(
          Effect.gen(function* consumeResourceManagerWork() {
            origin.assertCurrent();
            const result = yield* effect;
            origin.assertCurrent();

            return result;
          }),
        ),
      ),
  };
}
