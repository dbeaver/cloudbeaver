/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { acquireNavigationNodes, NavigationNodes } from '@cloudbeaver/core-navigation-tree/module';

import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { DataSynchronizationService } from '@cloudbeaver/core-root';
import { ResourceManagerEventHandler } from './ResourceManagerEventHandler.js';
import { ResourceManagerResource } from './ResourceManagerResource.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { ResourceManagerEventIngress } from './Effect/compatibility/ResourceManagerEventIngress.js';
import { ResourceManagerCompatibilityBootstrap } from './Effect/compatibility/ResourceManagerCompatibilityBootstrap.js';

class ResourceDirectory extends Context.Service<ResourceDirectory>()('cloudbeaver/ResourceDirectory', {
  make: Effect.gen(function* acquireResources() {
    const { sessionEvents, effects, synchronization } = yield* ProductSession;
    const nodes = yield* NavigationNodes;
    const events = new ResourceManagerEventHandler(sessionEvents);
    const ingress = new ResourceManagerEventIngress(effects);
    const resource = new ResourceManagerResource(events, synchronization, ingress);
    yield* Effect.addFinalizer(() => Effect.sync(() => resource[Symbol.dispose]()));
    resource.register();
    const compatibility = new ResourceManagerCompatibilityBootstrap(effects, resource);
    yield* Effect.addFinalizer(() => Effect.sync(() => compatibility[Symbol.dispose]()));

    return { events, ingress, resource, compatibility, bootstrap: new PluginBootstrap(nodes.projects) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireResourceDirectory(services?: ApplicationServices): ResourceDirectory['Service'] | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);
  const nodes = acquireNavigationNodes(services);

  if (!services || !registration || !nodes) {
    return undefined;
  }

  const inputs = Context.make(NavigationNodes, nodes).pipe(Context.add(ProductSession, Context.getUnsafe(services, ProductSession)));

  return Context.get(registration.acquire(ResourceDirectory.layer, inputs), ResourceDirectory);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-resource-manager',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const directory = acquireResourceDirectory(services);

    if (registerBootstrapSlot && directory) {
      serviceCollection
        .addTransient(ResourceManagerEventHandler, value(directory.events))
        .addTransient(ResourceManagerEventIngress, value(directory.ingress))
        .addTransient(ResourceManagerResource, value(directory.resource))
        .addTransient(ResourceManagerCompatibilityBootstrap, value(directory.compatibility))
        .addTransient(PluginBootstrap, value(directory.bootstrap));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => directory.bootstrap);
      registerBootstrapSlot(() => directory.compatibility);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(PluginBootstrap))
        .addSingleton(Bootstrap, proxy(ResourceManagerCompatibilityBootstrap));
    }

    serviceCollection
      .addSingleton(ResourceManagerEventHandler)
      .addSingleton(ResourceManagerEventIngress)
      .addSingleton(ResourceManagerCompatibilityBootstrap)
      .addSingleton(ResourceManagerResource, provider => {
        const resource = new ResourceManagerResource(
          provider.getService(ResourceManagerEventHandler),
          provider.getService(DataSynchronizationService),
          provider.getService(ResourceManagerEventIngress),
        );

        resource.register();

        return resource;
      })
      .addSingleton(PluginBootstrap);
  },
});
