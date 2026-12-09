/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ActiveUser } from '@cloudbeaver/core-authentication';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerConfiguration } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';

import { PluginBootstrap } from './PluginBootstrap.js';
import { ResourceManagerSettingsService } from './ResourceManagerSettingsService.js';
import { ResourceProjectsResource } from './ResourceProjectsResource.js';
import { ResourceManagerService } from './ResourceManagerService.js';
import { LocaleService } from './LocaleService.js';

export class ResourceManagerAccess extends Context.Service<ResourceManagerAccess, ResourceManagerService>()(
  '@cloudbeaver/plugin-resource-manager/ResourceManagerAccess',
) {
  static readonly layer = Layer.effect(
    ResourceManagerAccess,
    Effect.gen(function* makeResourceManagerAccess() {
      const user = yield* ActiveUser;
      const configuration = yield* ServerConfiguration;

      return new ResourceManagerService(user, configuration);
    }),
  );
}

export const resourceManagerAccessLayer = ResourceManagerAccess.layer.pipe(Layer.provide(Layer.merge(authenticationLayer, coreRootLayer)));

export class ResourceProjectCatalog extends Context.Service<ResourceProjectCatalog, Effect.Effect<ResourceProjectsResource>>()(
  '@cloudbeaver/plugin-resource-manager/ResourceProjectCatalog',
) {
  static readonly layer = Layer.effect(
    ResourceProjectCatalog,
    Effect.gen(function* makeResourceProjectCatalog() {
      const graphQL = yield* GraphQLTransport;
      const user = yield* ActiveUser;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.sync(() => new ResourceProjectsResource(graphQL, user)),
          resource => Effect.sync(() => resource.releaseListeners()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export const resourceProjectCatalogLayer = ResourceProjectCatalog.layer.pipe(Layer.provide(Layer.merge(GraphQLTransport.layer, authenticationLayer)));

class ResourceManagerStartup extends Context.Service<
  ResourceManagerStartup,
  { readonly settings: Effect.Effect<ResourceManagerSettingsService>; readonly locale: LocaleService; readonly plugin: PluginBootstrap }
>()('@cloudbeaver/plugin-resource-manager/ResourceManagerStartup') {
  static readonly layer = Layer.effect(
    ResourceManagerStartup,
    Effect.gen(function* makeResourceManagerStartup() {
      const localization = yield* Localization;
      const settings = yield* SettingsProviders;

      return ResourceManagerStartup.of({
        settings: yield* Effect.cached(Effect.sync(() => new ResourceManagerSettingsService(settings))),
        locale: new LocaleService(localization),
        plugin: new PluginBootstrap(),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-resource-manager',
  effectLayer: Layer.mergeAll(
    resourceManagerAccessLayer,
    resourceProjectCatalogLayer,
    ResourceManagerStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, settingsServicesLayer))),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(ResourceManagerSettingsService))
      .addSingleton(Dependency, proxy(ResourceProjectsResource))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ResourceManagerStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ResourceManagerStartup).plugin, App))
      .addSingleton(ResourceManagerSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceManagerStartup).settings), App))
      .addSingleton(ResourceProjectsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceProjectCatalog)), App))
      .addSingleton(ResourceManagerService, factory(app => app.getEffectService(ResourceManagerAccess), App));
  },
});
