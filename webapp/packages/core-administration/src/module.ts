/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { screenServicesLayer } from '@cloudbeaver/core-routing/module';
import { appStorageLayer } from '@cloudbeaver/core-storage/module';

import { AdministrationPermissionCatalog, PermissionsResource } from './PermissionsResource.js';
import { ConfigurationWizard, ConfigurationWizardService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardService.js';
import { ConfigurationWizardScreen, ConfigurationWizardScreenService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardScreenService.js';
import { AdministrationScreen, AdministrationScreenService } from './AdministrationScreen/AdministrationScreenService.js';
import { AdministrationLocale } from './AdministrationLocaleService.js';
import { AdministrationItems, AdministrationItemService } from './AdministrationItem/AdministrationItemService.js';
import { ServerConfigurationFeatureGroups, ServerConfigurationFeatureGroupsService } from './ServerConfigurationFeatureGroupsService.js';

export const administrationScreenLayer = AdministrationScreen.layer.pipe(
  Layer.provideMerge(AdministrationItems.layer),
  Layer.provide(Layer.mergeAll(coreRootLayer, notificationsLayer, screenServicesLayer, appStorageLayer)),
);

export const configurationWizardLayer = ConfigurationWizardScreen.layer.pipe(
  Layer.provideMerge(ConfigurationWizard.layer),
  Layer.provideMerge(administrationScreenLayer),
  Layer.provide(Layer.mergeAll(screenServicesLayer, coreRootLayer, notificationsLayer)),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-administration',
  effectLayer: Layer.mergeAll(
    configurationWizardLayer,
    AdministrationPermissionCatalog.layer.pipe(Layer.provide(coreRootLayer)),
    ServerConfigurationFeatureGroups.layer,
    AdministrationLocale.layer.pipe(Layer.provide(Localization.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AdministrationLocale), App))
      .addSingleton(Dependency, proxy(ConfigurationWizardScreenService))
      .addSingleton(Dependency, proxy(PermissionsResource))
      .addSingleton(AdministrationItemService, factory(app => app.getEffectService(AdministrationItems), App))
      .addSingleton(ServerConfigurationFeatureGroupsService, factory(app => app.getEffectService(ServerConfigurationFeatureGroups), App))
      .addSingleton(PermissionsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AdministrationPermissionCatalog)), App))
      .addSingleton(ConfigurationWizardService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConfigurationWizard)), App))
      .addSingleton(
        ConfigurationWizardScreenService,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConfigurationWizardScreen)), App),
      )
      .addSingleton(AdministrationScreenService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AdministrationScreen)), App));
  },
});
