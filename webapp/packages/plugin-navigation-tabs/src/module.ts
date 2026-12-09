/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { administrationScreenLayer } from '@cloudbeaver/core-administration/module';
import { AppScreenAreas } from '@cloudbeaver/core-app';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { activeProjectsLayer } from '@cloudbeaver/core-projects/module';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { appStorageLayer } from '@cloudbeaver/core-storage/module';

import { NavigationTabPreferences, NavigationTabsSettingsService } from './NavigationTabs/NavigationTabsSettingsService.js';
import { NavigationTabRegistry, NavigationTabsService } from './NavigationTabs/NavigationTabsService.js';
import { NavigationTabsStartup } from './PluginBootstrap.js';
import { NavigationTabsLocale } from './LocaleService.js';

export const navigationTabsLayer = NavigationTabRegistry.layer.pipe(
  Layer.provide(Layer.mergeAll(administrationScreenLayer, authenticationLayer, notificationsLayer, activeProjectsLayer, appStorageLayer)),
);

const navigationTabsStartupLayer = NavigationTabsStartup.layer.pipe(
  Layer.provideMerge(NavigationTabPreferences.layer),
  Layer.provide(Layer.merge(settingsServicesLayer, AppScreenAreas.layer)),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-navigation-tabs',
  effectLayer: Layer.mergeAll(navigationTabsLayer, navigationTabsStartupLayer, NavigationTabsLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(NavigationTabsLocale), App))
      .addSingleton(NavigationTabsSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTabPreferences)), App))
      .addSingleton(NavigationTabsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTabRegistry)), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(NavigationTabsStartup)), App));
  },
});
