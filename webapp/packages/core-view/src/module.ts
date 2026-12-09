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

import { Actions, ActionService } from './Action/ActionService.js';
import { KeyBindingService, KeyBindings } from './Action/KeyBinding/KeyBindingService.js';
import { ViewLocale } from './LocaleService.js';
import { Menus, MenuService } from './Menu/MenuService.js';
import { ActiveViews, ViewService } from './View/ViewService.js';

export const actionsAndMenusLayer = Menus.layer.pipe(Layer.provideMerge(Actions.layer), Layer.provideMerge(KeyBindings.layer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-view',
  effectLayer: Layer.mergeAll(actionsAndMenusLayer, ActiveViews.layer, ViewLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ViewLocale), App))
      .addSingleton(ActionService, factory(app => app.getEffectService(Actions), App))
      .addSingleton(ViewService, factory(app => app.getEffectService(ActiveViews), App))
      .addSingleton(MenuService, factory(app => app.getEffectService(Menus), App))
      .addSingleton(KeyBindingService, factory(app => app.getEffectService(KeyBindings), App));
  },
});
