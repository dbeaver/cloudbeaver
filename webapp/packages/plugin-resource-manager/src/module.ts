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
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';

import {
  Bootstrap,
  Dependency,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { SettingsProviderService } from '@cloudbeaver/core-settings';

import { PluginBootstrap } from './PluginBootstrap.js';
import { ResourceManagerSettingsRegistration, ResourceManagerSettingsRegistrationInputs } from './ResourceManagerSettingsRegistration.js';
import { ResourceManagerSettingsService } from './ResourceManagerSettingsService.js';
import { ResourceProjectsResource } from './ResourceProjectsResource.js';
import { ResourceManagerService } from './ResourceManagerService.js';
import { registerLocale } from './LocaleService.js';

class ResourceManager extends Context.Service<ResourceManager>()('cloudbeaver/ResourceManager', {
  make: Effect.gen(function* acquireManager() {
    const { effects, config } = yield* ProductSession;
    const { userResource } = yield* ProductAuthentication;
    const projects = new ResourceProjectsResource(effects, userResource);
    const bootstrap = new PluginBootstrap(projects);
    yield* Effect.addFinalizer(() => Effect.sync(() => bootstrap[Symbol.dispose]()));

    return { manager: new ResourceManagerService(userResource, config), projects, bootstrap, userResource };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireResourceManager(services?: ApplicationServices): ResourceManager['Service'] | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

  if (!services || !registration) {
    return undefined;
  }

  const inputs = Context.make(ProductSession, Context.getUnsafe(services, ProductSession)).pipe(
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
  );

  return Context.get(registration.acquire(ResourceManager.layer, inputs), ResourceManager);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-resource-manager',

  configure: (
    serviceCollection,
    registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const resources = acquireResourceManager(services);

    if (registerBootstrapSlot && registerAfterBootstrap && services && resources) {
      const registration = Context.getUnsafe(services, ApplicationRegistration.context);
      const { settings } = Context.getUnsafe(services, ProductSession);
      const inputs = Context.make(ResourceManagerSettingsRegistrationInputs, settings.provider);
      const acquireSettings = () =>
        Context.get(registration.acquire(ResourceManagerSettingsRegistration.layer, inputs), ResourceManagerSettingsRegistration);

      registerAfterBootstrap(() => {
        acquireSettings();
      });

      serviceCollection
        .addTransient(ResourceManagerSettingsService, acquireSettings)
        .addTransient(ResourceProjectsResource, value(resources.projects))
        .addTransient(ResourceManagerService, value(resources.manager));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => resources.bootstrap);

      return;
    }

    serviceCollection
      .addSingleton(Dependency, proxy(ResourceManagerSettingsService))
      .addSingleton(Bootstrap, registerLocale)
      .addSingleton(Bootstrap, PluginBootstrap);

    serviceCollection.addSingleton(ResourceManagerSettingsService, provider => {
      const settingsProviderService = provider.getService(SettingsProviderService);

      const service = new ResourceManagerSettingsService(settingsProviderService);

      service.activate();

      return service;
    });

    serviceCollection.addSingleton(ResourceProjectsResource).addSingleton(ResourceManagerService);
  },
});
