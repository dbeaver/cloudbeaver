/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { authenticationLayer, userDataLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { appNavigationLayer } from '@cloudbeaver/core-ui/module';

import { ActiveProjects, ProjectsService } from './ProjectsService.js';
import { ProjectCatalog, ProjectInfoResource } from './ProjectInfoResource.js';
import { ProjectEvents, ProjectInfoEventHandler } from './ProjectInfoEventHandler.js';
import { ProjectsLocale } from './LocaleService.js';

export const projectCatalogLayer = ProjectCatalog.layer.pipe(Layer.provide(Layer.merge(coreRootLayer, authenticationLayer)));

export const activeProjectsLayer = ActiveProjects.layer.pipe(
  Layer.provideMerge(ProjectEvents.layer),
  Layer.provideMerge(projectCatalogLayer),
  Layer.provide(Layer.mergeAll(coreRootLayer, authenticationLayer, userDataLayer, appNavigationLayer)),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-projects',
  effectLayer: Layer.merge(activeProjectsLayer, ProjectsLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ProjectsLocale), App))
      .addSingleton(Dependency, proxy(ProjectsService))
      .addSingleton(Dependency, proxy(ProjectInfoResource))
      .addSingleton(ProjectsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ActiveProjects).service), App))
      .addSingleton(ProjectInfoResource, factory(app => app.getEffectService(ProjectCatalog), App))
      .addSingleton(ProjectInfoEventHandler, factory(app => app.getEffectService(ProjectEvents), App));
  },
});
