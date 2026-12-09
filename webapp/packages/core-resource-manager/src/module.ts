/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ProjectNavNodes } from '@cloudbeaver/core-navigation-tree';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { ActiveProjects } from '@cloudbeaver/core-projects';
import { activeProjectsLayer } from '@cloudbeaver/core-projects/module';
import { DataSynchronization, SessionEvents } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';

import { ResourceManagerEventHandler } from './ResourceManagerEventHandler.js';
import { ResourceManagerResource } from './ResourceManagerResource.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

export class ResourceManagerEvents extends Context.Service<ResourceManagerEvents, Effect.Effect<ResourceManagerEventHandler>>()(
  '@cloudbeaver/core-resource-manager/ResourceManagerEvents',
) {
  static readonly layer = Layer.effect(
    ResourceManagerEvents,
    Effect.gen(function* makeResourceManagerEvents() {
      const source = yield* SessionEvents;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.sync(() => new ResourceManagerEventHandler(source)),
          handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export class ManagedResources extends Context.Service<ManagedResources, Effect.Effect<ResourceManagerResource>>()(
  '@cloudbeaver/core-resource-manager/ManagedResources',
) {
  static readonly layer = Layer.effect(
    ManagedResources,
    Effect.gen(function* makeManagedResources() {
      const graphQL = yield* GraphQLTransport;
      const projects = yield* ActiveProjects;
      const events = yield* ResourceManagerEvents;
      const synchronization = yield* DataSynchronization;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.gen(function* makeResourceManagerResource() {
            const activeProjects = yield* projects.service;
            const eventHandler = yield* events;

            return new ResourceManagerResource(graphQL, activeProjects, eventHandler, synchronization.legacy);
          }),
          resource => Effect.sync(() => resource.releaseListeners()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export const managedResourcesLayer = ManagedResources.layer.pipe(
  Layer.provideMerge(ResourceManagerEvents.layer),
  Layer.provide(Layer.merge(coreRootLayer, activeProjectsLayer)),
);

class ResourceManagerStartup extends Context.Service<ResourceManagerStartup, { readonly locale: LocaleService; readonly project: PluginBootstrap }>()(
  '@cloudbeaver/core-resource-manager/ResourceManagerStartup',
) {
  static readonly layer = Layer.effect(
    ResourceManagerStartup,
    Effect.gen(function* makeResourceManagerStartup() {
      const localization = yield* Localization;
      const projectNodes = yield* ProjectNavNodes;

      return ResourceManagerStartup.of({ locale: new LocaleService(localization), project: new PluginBootstrap(projectNodes) });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-resource-manager',
  effectLayer: Layer.merge(
    managedResourcesLayer,
    ResourceManagerStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, navNodeManagementLayer))),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ResourceManagerStartup).locale, App))
      .addSingleton(Bootstrap, proxy(PluginBootstrap))
      .addSingleton(Dependency, proxy(ResourceManagerResource))
      .addSingleton(ResourceManagerEventHandler, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceManagerEvents)), App))
      .addSingleton(ResourceManagerResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ManagedResources)), App))
      .addSingleton(PluginBootstrap, factory(app => app.getEffectService(ResourceManagerStartup).project, App));
  },
});
