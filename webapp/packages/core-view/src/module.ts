/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  type ApplicationServices,
  type IServiceCollection,
  ModuleRegistry,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
  value,
} from '@cloudbeaver/core-di';
import { Context, Effect, Layer } from 'effect';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { acquireActiveViewObservation } from './View/ActiveViewObservation.js';
import { acquireActiveViewOwner } from './View/ActiveViewOwner.js';
import { ViewService } from './View/ViewService.js';
import { MenuService } from './Menu/MenuService.js';
import { registerLocale } from './LocaleService.js';
import { acquireKeyBindingRegistry } from './Action/KeyBinding/KeyBindingRegistry.js';
import { KeyBindingService } from './Action/KeyBinding/KeyBindingService.js';
import { ActionService } from './Action/ActionService.js';
import { acquireActionRegistry } from './Action/ActionRegistry.js';

export class ProductView extends Context.Service<
  ProductView,
  {
    readonly bindings: KeyBindingService;
    readonly actions: ActionService;
    readonly menus: MenuService;
    readonly view: ViewService;
  }
>()('cloudbeaver/ProductView') {
  static layer(registration: ApplicationRegistration): Layer.Layer<ProductView> {
    return Layer.effect(
      this,
      Effect.gen(function* acquireProductView() {
        const bindings = new KeyBindingService(acquireKeyBindingRegistry(registration));
        const actions = new ActionService(bindings, acquireActionRegistry(registration));
        const menus = yield* Effect.acquireRelease(
          Effect.sync(() => new MenuService(actions)),
          owner => Effect.sync(() => owner[Symbol.dispose]()),
        );

        const view = new ViewService(acquireActiveViewOwner(registration), acquireActiveViewObservation(registration));

        return { bindings, actions, menus, view };
      }),
    );
  }
}

export function productView(services?: ApplicationServices): ProductView['Service'] | undefined {
  return services && Context.getOrUndefined(services, ProductView);
}

export function bindProductView(services: IServiceCollection, source: ProductView['Service']): void {
  services
    .addTransient(KeyBindingService, value(source.bindings))
    .addTransient(ActionService, value(source.actions))
    .addTransient(MenuService, value(source.menus))
    .addTransient(ViewService, value(source.view));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-view',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale);
    }

    if (serviceCollection.getDescriptors(ActionService).length) {
      return;
    }

    serviceCollection
      .addSingleton(ActionService, provider => {
        const bindings = provider.getService(KeyBindingService);
        const [registration] = provider.getServices(ApplicationRegistration);

        return new ActionService(bindings, registration ? acquireActionRegistry(registration) : undefined);
      })
      .addSingleton(ViewService, provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        return registration ? new ViewService(acquireActiveViewOwner(registration), acquireActiveViewObservation(registration)) : new ViewService();
      })
      .addSingleton(MenuService)
      .addSingleton(KeyBindingService, provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        return new KeyBindingService(registration ? acquireKeyBindingRegistry(registration) : undefined);
      });
  },
});
