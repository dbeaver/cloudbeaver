/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { screenServicesLayer } from '@cloudbeaver/core-routing/module';

import { AppLocale } from './AppLocaleService.js';
import { AppScreenStartup } from './AppScreen/AppScreenBootstrap.js';
import { AppScreenAreas, AppScreenService } from './AppScreen/AppScreenService.js';
import { SkipNavigation, SkipNavService } from './AppScreen/SkipNavService.js';

const appScreenLayer = AppScreenStartup.layer.pipe(
  Layer.provideMerge(SkipNavigation.layer),
  Layer.provideMerge(AppScreenAreas.layer),
  Layer.provide(screenServicesLayer),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-app',
  effectLayer: Layer.merge(appScreenLayer, AppLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AppLocale), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AppScreenStartup)), App))
      .addSingleton(AppScreenService, factory(app => app.getEffectService(AppScreenAreas), App))
      .addSingleton(SkipNavService, factory(app => app.getEffectService(SkipNavigation), App));
  },
});
