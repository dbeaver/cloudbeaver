/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { Context } from 'effect';
import { TabsBootstrap } from './Tabs/TabsBootstrap.js';
import { SideBarPanelService } from './SideBarPanel/SideBarPanelService.js';
import { LeftBarPanelService } from './SideBarPanel/LeftBarPanelService.js';
import { NavigationService } from './Screens/AppScreen/NavigationService.js';
import { OptionsPanelService } from './Screens/AppScreen/OptionsPanelService.js';
import { ApplicationOptionsPanel, OptionsPanelNavigation, optionsPanelLayer } from './Screens/AppScreen/optionsPanelLayer.js';
import { LocaleService } from './LocaleService.js';
import { ClipboardBootstrap } from './Clipboard/ClipboardBootstrap.js';
import { ClipboardService } from './Clipboard/ClipboardService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-ui',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(ClipboardBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(TabsBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(ClipboardBootstrap))
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(TabsBootstrap));
    }

    serviceCollection
      .addSingleton(ClipboardService)
      .addSingleton(TabsBootstrap)
      .addSingleton(SideBarPanelService)
      .addSingleton(LeftBarPanelService)
      .addSingleton(NavigationService)
      .addSingleton(OptionsPanelService, provider => {
        const navigation = provider.getService(NavigationService);
        const [registration] = provider.getServices(ApplicationRegistration);

        return registration
          ? Context.get(registration.acquire(optionsPanelLayer, Context.make(OptionsPanelNavigation, navigation)), ApplicationOptionsPanel)
          : new OptionsPanelService(navigation);
      })
      .addSingleton(ClipboardBootstrap);
  },
});
