/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { NavigationWriteLanes, type NavigationBindings } from '@cloudbeaver/core-navigation-tree';
import { projectDirectoryState, selectedProjectIds } from '@cloudbeaver/core-projects';
import { GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { type Context, Effect, Layer, Scope } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';

import { ResourceManagerApi } from '../api/ResourceManagerApi.js';
import { ResourceManager } from '../domain/ResourceManager.js';
import { ResourceManagerInventory } from '../domain/ResourceManagerInventory.js';
import { resourceManagerBindings } from '../session/resourceManagerBindings.js';

export function initializeResourceManager(
  transport: Context.Service.Shape<typeof GraphQLTransport>,
  domain: Scope.Scope,
  navigation: NavigationBindings,
): Effect.Effect<void, never, Scope.Scope | AtomRegistry.AtomRegistry> {
  return Effect.gen(function* initializeResourceManagerBindings() {
    const services = yield* Layer.buildWithScope(
      ResourceManager.layer(navigation).pipe(
        Layer.provide(
          ResourceManagerApi.layer.pipe(Layer.provide(Layer.mergeAll(transport.protocolLayer, Layer.succeed(GraphQLTransport, transport)))),
        ),
        Layer.provide(Layer.succeed(NavigationWriteLanes, navigation.writeLanes)),
      ),
      domain,
    );

    const resourceManager = yield* Effect.provideContext(ResourceManager, services);
    const inventory = new ResourceManagerInventory(navigation);
    const registry = yield* AtomRegistry.AtomRegistry;
    const directory = registry.get(projectDirectoryState);
    const readRoot = Effect.gen(function* readResourceManagerRoot() {
      if (!directory || registry.get(projectDirectoryState) !== directory) {
        return yield* Effect.fail(new Error('Resource manager project membership is unavailable'));
      }

      const projects = yield* Effect.provideService(directory.readAdmittedSnapshot, AtomRegistry.AtomRegistry, registry);
      const snapshot = registry.get(directory.snapshot);

      if (!snapshot.current || snapshot.projects !== projects) {
        return yield* Effect.fail(new Error('Resource manager project membership was superseded'));
      }

      return {
        projects: Object.freeze(projects.map(project => project.id)),
        current: () => {
          const latest = registry.get(directory.snapshot);

          return registry.get(projectDirectoryState) === directory && latest.current && latest.revision === snapshot.revision;
        },
      };
    });

    if (directory) {
      const unsubscribe = registry.subscribe(directory.snapshot, () => inventory.notifyChange());
      yield* Scope.addFinalizer(domain, Effect.sync(unsubscribe));

      const selectedRoots = Atom.make(get => {
        const selected = get(selectedProjectIds);
        const projects = get(directory.projects);

        return selected.filter(id => projects.some(project => project.id === id));
      });

      const stopSelection = registry.subscribe(selectedRoots, paths => {
        if (registry.get(resourceManagerBindings)?.inventory === inventory) {
          inventory.invalidateProjects(paths);
        }
      });

      yield* Scope.addFinalizer(domain, Effect.sync(stopSelection));
    }

    yield* Scope.addFinalizer(
      domain,
      Effect.sync(() => inventory.close()),
    );

    yield* Atom.set(resourceManagerBindings, { resourceManager, navigation, inventory, readRoot });
    yield* Effect.addFinalizer(() => Atom.set(resourceManagerBindings, null));
  });
}
