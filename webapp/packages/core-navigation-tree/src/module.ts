/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { appNavigationLayer } from '@cloudbeaver/core-ui/module';

import { ProjectNavNodes, ProjectsNavNodeService } from './NodesManager/ProjectsNavNodeService.js';
import { NavigationTreeCache, NavTreeResource } from './NodesManager/NavTreeResource.js';
import { NavNodeManagement, NavNodeManagerService } from './NodesManager/NavNodeManagerService.js';
import { NavMetadataEventHandler, NavMetadataEvents } from './NodesManager/NavMetadataEventHandler.js';
import { NavMetadataRefresh } from './NodesManager/NavMetadataRefreshBootstrap.js';
import { NavNodeCatalog, NavNodeInfoResource } from './NodesManager/NavNodeInfoResource.js';
import { DatabaseObjects, DBObjectResource } from './NodesManager/DBObjectResource.js';
import { NavTreePreferences, NavTreeSettingsService } from './NavTreeSettingsService.js';
import { NavigationTreeLocale } from './LocaleService.js';

export const navNodeCatalogLayer = NavNodeCatalog.layer.pipe(Layer.provide(Layer.merge(GraphQLTransport.layer, authenticationLayer)));

export const navigationTreeLayer = NavigationTreeCache.layer.pipe(
  Layer.provideMerge(Layer.merge(navNodeCatalogLayer, NavTreePreferences.layer)),
  Layer.provide(Layer.mergeAll(coreRootLayer, authenticationLayer, projectCatalogLayer, settingsServicesLayer)),
);

export const navNodeManagementLayer = NavNodeManagement.layer.pipe(
  Layer.provideMerge(ProjectNavNodes.layer),
  Layer.provideMerge(navigationTreeLayer),
  Layer.provide(Layer.merge(projectCatalogLayer, appNavigationLayer)),
);

const databaseObjectsLayer = DatabaseObjects.layer.pipe(Layer.provide(Layer.merge(navigationTreeLayer, GraphQLTransport.layer)));

const navMetadataLayer = NavMetadataRefresh.layer.pipe(
  Layer.provideMerge(NavMetadataEvents.layer),
  Layer.provide(Layer.merge(coreRootLayer, navNodeManagementLayer)),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-navigation-tree',
  effectLayer: Layer.mergeAll(
    navNodeManagementLayer,
    databaseObjectsLayer,
    navMetadataLayer,
    NavigationTreeLocale.layer.pipe(Layer.provide(Localization.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(NavigationTreeLocale), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavMetadataRefresh)), App))
      .addSingleton(Bootstrap, proxy(NavNodeManagerService))
      .addSingleton(Dependency, proxy(NavTreeSettingsService))
      .addSingleton(Dependency, proxy(NavTreeResource))
      .addSingleton(Dependency, proxy(NavNodeInfoResource))
      .addSingleton(Dependency, proxy(DBObjectResource))
      .addSingleton(ProjectsNavNodeService, factory(app => app.getEffectService(ProjectNavNodes), App))
      .addSingleton(NavTreeResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTreeCache).resource), App))
      .addSingleton(NavNodeManagerService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavNodeManagement)), App))
      .addSingleton(NavMetadataEventHandler, factory(app => app.getEffectService(NavMetadataEvents), App))
      .addSingleton(NavNodeInfoResource, factory(app => app.getEffectService(NavNodeCatalog), App))
      .addSingleton(DBObjectResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DatabaseObjects)), App))
      .addSingleton(NavTreeSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavTreePreferences).service), App));
  },
});
