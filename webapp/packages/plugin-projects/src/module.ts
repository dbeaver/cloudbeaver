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

import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

class ProjectsStartup extends Context.Service<ProjectsStartup, { readonly locale: LocaleService; readonly plugin: PluginBootstrap }>()(
  '@cloudbeaver/plugin-projects/ProjectsStartup',
) {
  static readonly layer = Layer.effect(
    ProjectsStartup,
    Effect.map(Localization, localization => ProjectsStartup.of({ locale: new LocaleService(localization), plugin: new PluginBootstrap() })),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-projects',
  effectLayer: ProjectsStartup.layer.pipe(Layer.provide(Localization.layer)),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ProjectsStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ProjectsStartup).plugin, App));
  },
});
