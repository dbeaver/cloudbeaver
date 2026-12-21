/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  type ApplicationServices,
  Bootstrap,
  type IServiceCollection,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
  value,
} from '@cloudbeaver/core-di';
import type { CommonDialogService } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import { bindProductView, ProductView } from '@cloudbeaver/core-view/module';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductRouting } from '@cloudbeaver/core-routing/module';
import { Context, Effect, Layer } from 'effect';
import { TabsBootstrap } from './Tabs/TabsBootstrap.js';
import { SideBarPanelService } from './SideBarPanel/SideBarPanelService.js';
import { LeftBarPanelService } from './SideBarPanel/LeftBarPanelService.js';
import { NavigationService } from './Screens/AppScreen/NavigationService.js';
import { OptionsPanelService } from './Screens/AppScreen/OptionsPanelService.js';
import { ApplicationOptionsPanel, OptionsPanelNavigation, optionsPanelLayer } from './Screens/AppScreen/optionsPanelLayer.js';
import { registerLocale } from './LocaleService.js';
import { ClipboardBootstrap } from './Clipboard/ClipboardBootstrap.js';
import { ClipboardService } from './Clipboard/ClipboardService.js';

type PresentationInputs = {
  readonly registration: ApplicationRegistration;
  readonly notifications: NotificationService;
  readonly dialogs: CommonDialogService;
  readonly localization: LocalizationService;
};

export class ProductUI extends Context.Service<ProductUI>()('cloudbeaver/ProductUI', {
  make: (inputs: PresentationInputs) =>
    Effect.gen(function* acquirePresentation() {
      const view = yield* ProductView;
      const navigation = yield* OptionsPanelNavigation;
      const optionsPanel = yield* ApplicationOptionsPanel;
      const leftBar = new LeftBarPanelService();
      const sideBar = new SideBarPanelService();
      const clipboard = new ClipboardService(inputs.notifications);
      const clipboardBootstrap = new ClipboardBootstrap(clipboard);
      const tabs = new TabsBootstrap(view.actions, view.menus);
      yield* Effect.addFinalizer(() => Effect.sync(() => clipboardBootstrap[Symbol.dispose]()));
      yield* Effect.addFinalizer(() => Effect.sync(() => tabs[Symbol.dispose]()));

      return { ...inputs, view, navigation, optionsPanel, leftBar, sideBar, clipboard, clipboardBootstrap, tabs };
    }),
}) {
  static layer(inputs: PresentationInputs): Layer.Layer<ProductUI | ProductView, never, ProductRouting> {
    const navigation = Layer.effect(
      OptionsPanelNavigation,
      Effect.flatMap(ProductRouting, ({ router }) =>
        Effect.acquireRelease(
          Effect.sync(() => new NavigationService(router)),
          service => Effect.sync(() => service[Symbol.dispose]()),
        ),
      ),
    );

    return Layer.effect(this, this.make(inputs)).pipe(
      Layer.provide(optionsPanelLayer.pipe(Layer.provideMerge(navigation))),
      Layer.provideMerge(ProductView.layer(inputs.registration)),
    );
  }
}

export function productUI(services: ApplicationServices | undefined): ProductUI['Service'] | undefined {
  return services && Context.getOrUndefined(services, ProductUI);
}

export function bindProductUI(services: IServiceCollection, source: ProductUI['Service']): void {
  bindProductView(services, source.view);
  services
    .addTransient(NavigationService, value(source.navigation))
    .addTransient(OptionsPanelService, value(source.optionsPanel))
    .addTransient(LeftBarPanelService, value(source.leftBar))
    .addTransient(SideBarPanelService, value(source.sideBar))
    .addTransient(ClipboardService, value(source.clipboard))
    .addTransient(ClipboardBootstrap, value(source.clipboardBootstrap))
    .addTransient(TabsBootstrap, value(source.tabs));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-ui',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ui = productUI(services);

    if (registerBootstrapSlot && ui) {
      registerBootstrapSlot(() => ui.clipboardBootstrap);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => ui.tabs);
    } else {
      serviceCollection
        .addSingleton(SideBarPanelService)
        .addSingleton(LeftBarPanelService)
        .addSingleton(NavigationService)
        .addSingleton(OptionsPanelService)
        .addSingleton(ClipboardService)
        .addSingleton(TabsBootstrap)
        .addSingleton(ClipboardBootstrap)
        .addSingleton(Bootstrap, proxy(ClipboardBootstrap))
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(TabsBootstrap));
    }
  },
});
