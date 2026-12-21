/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductProjects } from '@cloudbeaver/core-projects/module';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';

import { AppAuthService, UserInfoResource } from '@cloudbeaver/core-authentication';
import {
  type ApplicationServices,
  type IServiceCollection,
  value,
  Bootstrap,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { ProjectsNavNodeService } from './NodesManager/ProjectsNavNodeService.js';
import { NavTreeResource } from './NodesManager/NavTreeResource.js';
import { NavNodeManagerService } from './NodesManager/NavNodeManagerService.js';
import { NavTreeSettingsService } from './NavTreeSettingsService.js';
import { registerLocale } from './LocaleService.js';

export class ProductNavigation extends Context.Service<ProductNavigation>()('cloudbeaver/ProductNavigation', {
  make: Effect.gen(function* acquireProductNavigation() {
    const { settings, effects } = yield* ProductSession;
    const { auth, userResource } = yield* ProductAuthentication;
    const { info } = yield* ProductProjects;
    const navSettings = yield* Effect.acquireRelease(
      Effect.sync(() => new NavTreeSettingsService(settings.provider, settings.manager)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    navSettings.register();
    const navTreeResource = yield* Effect.acquireRelease(
      Effect.sync(() => new NavTreeResource(navSettings, userResource, info, auth, effects)),
      resource => Effect.sync(() => resource.dispose()),
    );

    return { navSettings, navTreeResource };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function productNavigation(services?: ApplicationServices): ProductNavigation['Service'] | undefined {
  return services && Context.getOrUndefined(services, ProductNavigation);
}

export function bindProductNavigation(services: IServiceCollection, source: ProductNavigation['Service']): void {
  services.addTransient(NavTreeResource, value(source.navTreeResource)).addTransient(NavTreeSettingsService, value(source.navSettings));
}

export class NavigationNodes extends Context.Service<NavigationNodes>()('cloudbeaver/NavigationNodes', {
  make: Effect.gen(function* acquireNodes() {
    const { navTreeResource } = yield* ProductNavigation;
    const { info } = yield* ProductProjects;
    const { navigation } = yield* ProductUI;
    const projects = new ProjectsNavNodeService(navTreeResource, info);
    const manager = yield* Effect.acquireRelease(
      Effect.sync(() => new NavNodeManagerService(navTreeResource, projects, navigation)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    return { projects, manager };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireNavigationNodes(services?: ApplicationServices): NavigationNodes['Service'] | undefined {
  const ui = productUI(services);

  if (!services || !ui) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ProductNavigation, Context.getUnsafe(services, ProductNavigation)),
    Context.add(ProductProjects, Context.getUnsafe(services, ProductProjects)),
  );

  return Context.get(ui.registration.acquire(NavigationNodes.layer, inputs), NavigationNodes);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-navigation-tree',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const nodes = acquireNavigationNodes(services);

    if (registerBootstrapSlot && nodes) {
      serviceCollection.addTransient(ProjectsNavNodeService, value(nodes.projects)).addTransient(NavNodeManagerService, value(nodes.manager));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => nodes.manager);
    } else {
      serviceCollection.addSingleton(ProjectsNavNodeService).addSingleton(NavNodeManagerService);
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, proxy(NavNodeManagerService));
    }

    if (!serviceCollection.getDescriptors(NavTreeResource).length) {
      serviceCollection

        .addSingleton(NavTreeResource, provider => {
          const resource = new NavTreeResource(
            provider.getService(NavTreeSettingsService),
            provider.getService(UserInfoResource),
            provider.getService(ProjectInfoResource),
            provider.getService(AppAuthService),
            provider.getService(EffectCompatibilityBootstrap),
          );

          return resource;
        })

        .addSingleton(NavTreeSettingsService, provider => {
          const service = new NavTreeSettingsService(provider.getService(SettingsProviderService), provider.getService(SettingsManagerService));

          try {
            service.register();
          } catch (error) {
            service[Symbol.dispose]();
            throw error;
          }

          return service;
        });
    }
  },
});
