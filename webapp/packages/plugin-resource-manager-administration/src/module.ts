/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerConfigurationPanels, serverConfigurationPanelsLayer } from '@cloudbeaver/plugin-administration/module';

import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

class ResourceManagerAdministrationStartup extends Context.Service<ResourceManagerAdministrationStartup, {
  readonly locale: LocaleService;
  readonly workspace: Effect.Effect<PluginBootstrap>;
}>()('@cloudbeaver/plugin-resource-manager-administration/ResourceManagerAdministrationStartup') {
  static readonly layer = Layer.effect(
    ResourceManagerAdministrationStartup,
    Effect.gen(function* makeResourceManagerAdministrationStartup() {
      const localization = yield* Localization;
      const panels = yield* ServerConfigurationPanels;

      return ResourceManagerAdministrationStartup.of({
        locale: new LocaleService(localization),
        workspace: yield* Effect.cached(Effect.map(panels.configuration, panel => new PluginBootstrap(panel))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-resource-manager-administration',
  effectLayer: ResourceManagerAdministrationStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, serverConfigurationPanelsLayer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ResourceManagerAdministrationStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResourceManagerAdministrationStartup).workspace), App));
  },
});
