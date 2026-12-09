/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ApplicationRouter } from '@cloudbeaver/core-routing';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { TabsBootstrap, TabsStartup } from './Tabs/TabsBootstrap.js';
import { AppRightSidebar, SideBarPanelService } from './SideBarPanel/SideBarPanelService.js';
import { AppLeftSidebar, LeftBarPanelService } from './SideBarPanel/LeftBarPanelService.js';
import { AppBottomPanel, BottomPanelService } from './SideBarPanel/BottomPanelService.js';
import { AppNavigation, NavigationService } from './Screens/AppScreen/NavigationService.js';
import { AppOptionsPanel, OptionsPanelService } from './Screens/AppScreen/OptionsPanelService.js';
import { CoreUILocale } from './LocaleService.js';
import { ClipboardBootstrap, ClipboardStartup } from './Clipboard/ClipboardBootstrap.js';
import { AppClipboard, ClipboardService } from './Clipboard/ClipboardService.js';

export const appNavigationLayer = AppNavigation.layer.pipe(Layer.provide(ApplicationRouter.layer));

export const optionsPanelLayer = AppOptionsPanel.layer.pipe(Layer.provideMerge(appNavigationLayer));
const clipboardLayer = ClipboardStartup.layer.pipe(Layer.provideMerge(AppClipboard.layer), Layer.provide(notificationsLayer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-ui',
  effectLayer: Layer.mergeAll(
    optionsPanelLayer,
    clipboardLayer,
    AppRightSidebar.layer,
    AppLeftSidebar.layer,
    AppBottomPanel.layer,
    CoreUILocale.layer.pipe(Layer.provide(Localization.layer)),
    TabsStartup.layer.pipe(Layer.provide(actionsAndMenusLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(ClipboardBootstrap))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(CoreUILocale), App))
      .addSingleton(Bootstrap, proxy(TabsBootstrap))
      .addSingleton(ClipboardService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AppClipboard).service), App))
      .addSingleton(TabsBootstrap, factory(app => app.getEffectService(TabsStartup), App))
      .addSingleton(SideBarPanelService, factory(app => app.getEffectService(AppRightSidebar), App))
      .addSingleton(LeftBarPanelService, factory(app => app.getEffectService(AppLeftSidebar), App))
      .addSingleton(BottomPanelService, factory(app => app.getEffectService(AppBottomPanel), App))
      .addSingleton(NavigationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AppNavigation).service), App))
      .addSingleton(OptionsPanelService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AppOptionsPanel).service), App))
      .addSingleton(ClipboardBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ClipboardStartup)), App));
  },
});
