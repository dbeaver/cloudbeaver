/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type IServiceCollection,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductRouting } from '@cloudbeaver/core-routing/module';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { bindProductView, ProductView } from '@cloudbeaver/core-view/module';
import { acquireProductVersion } from '@cloudbeaver/core-version/module';
import type { IBoundBodyProps } from './BoundBody.js';
import { productUI, ProductUI } from '@cloudbeaver/core-ui/module';
import { Context, Effect, Layer } from 'effect';
import { AppScreenService } from './AppScreen/AppScreenService.js';
import { AppScreenBootstrap } from './AppScreen/AppScreenBootstrap.js';
import { SkipNavService } from './AppScreen/SkipNavService.js';
import { AppLocaleService } from './AppLocaleService.js';
import { registerAppLocale } from './AppLocaleRegistration.js';

class ApplicationScreen extends Context.Service<ApplicationScreen>()('cloudbeaver/ApplicationScreen', {
  make: Effect.gen(function* acquireScreen() {
    const ui = yield* ProductUI;
    const { screens } = yield* ProductRouting;
    const screen = new AppScreenService();
    const skip = new SkipNavService(screen);
    const bootstrap = new AppScreenBootstrap(screens, skip, screen, ui.sideBar, ui.leftBar, ui.optionsPanel);
    yield* Effect.addFinalizer(() => Effect.sync(() => bootstrap[Symbol.dispose]()));

    return { screen, skip, bootstrap, locale: { register: () => registerAppLocale(ui.localization, ui.registration), load() {} } };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireBodyReaders(services: ApplicationServices): Pick<IBoundBodyProps, 'version' | 'menuReader'> {
  return { version: acquireProductVersion(services), menuReader: productUI(services)?.view.menus };
}

export function bindStandaloneViews(builder: IServiceCollection, registration: ApplicationRegistration): NonNullable<IBoundBodyProps['menuReader']> {
  const view = Context.get(registration.acquire(ProductView.layer(registration), Context.empty()), ProductView);
  bindProductView(builder, view);

  return view.menus;
}

export function acquireApplicationScreen(services?: ApplicationServices): ApplicationScreen['Service'] | undefined {
  const ui = productUI(services);

  if (!services || !ui) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(Context.add(ProductRouting, Context.getUnsafe(services, ProductRouting)));

  return Context.get(ui.registration.acquire(ApplicationScreen.layer, inputs), ApplicationScreen);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-app',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const app = acquireApplicationScreen(services);

    if (registerBootstrapSlot && app) {
      serviceCollection.addTransient(AppScreenService, value(app.screen)).addTransient(SkipNavService, value(app.skip));
      registerBootstrapSlot(() => app.locale);
      registerBootstrapSlot(() => app.bootstrap);
    } else {
      serviceCollection.addSingleton(AppScreenService).addSingleton(SkipNavService);
      serviceCollection.addSingleton(Bootstrap, AppLocaleService).addSingleton(Bootstrap, AppScreenBootstrap);
    }
  },
});
