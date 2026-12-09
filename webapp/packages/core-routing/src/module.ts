/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { ApplicationWindows, WindowsService } from './WindowsService.js';
import { ApplicationScreens, ScreenService } from './Screen/ScreenService.js';
import { ApplicationRouter, RouterService } from './RouterService.js';

export const screenServicesLayer = ApplicationScreens.layer.pipe(Layer.provideMerge(ApplicationRouter.layer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-routing',
  effectLayer: Layer.merge(screenServicesLayer, ApplicationWindows.layer),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(RouterService))
      .addSingleton(RouterService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ApplicationRouter).service), App))
      .addSingleton(WindowsService, factory(app => app.getEffectService(ApplicationWindows), App))
      .addSingleton(ScreenService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ApplicationScreens).service), App));
  },
});
