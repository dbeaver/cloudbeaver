/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { ProductServer, ProductSession } from '@cloudbeaver/core-root/module';
import { ProductRouting } from '@cloudbeaver/core-routing/module';
import { ScreenRegistry } from '@cloudbeaver/core-routing';

import { ConfigurationWizardService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardService.js';
import { ConfigurationWizardScreenService } from './AdministrationScreen/ConfigurationWizard/ConfigurationWizardScreenService.js';
import {
  configurationWizardRouteLayer,
  ConfigurationWizardRouteInputs,
} from './AdministrationScreen/ConfigurationWizard/configurationWizardRoute.js';
import { AdministrationScreenService } from './AdministrationScreen/AdministrationScreenService.js';
import { AdministrationScreenEvents } from './AdministrationScreen/AdministrationScreenEvents.js';
import { administrationScreenRouteLayer, AdministrationScreenRouteInputs } from './AdministrationScreen/administrationScreenRoute.js';
import { registerAdministrationPermissionUpdates } from './AdministrationScreen/registerAdministrationPermissionUpdates.js';
import { registerAdministrationScreenStorage } from './AdministrationScreen/registerAdministrationScreenStorage.js';
import { registerLocale } from './AdministrationLocaleService.js';
import { AdministrationActivation } from './AdministrationItem/AdministrationActivation.js';
import { AdministrationItemService } from './AdministrationItem/AdministrationItemService.js';
import { administrationLayer, AdministrationPresentation } from './AdministrationItem/administrationPresentationLayer.js';
import { AdministrationRegistry } from './AdministrationItem/AdministrationRegistry.js';
import { ServerConfigurationFeatureGroups } from './ServerConfigurationFeatureGroups.js';
import { ServerConfigurationFeatureGroupsService } from './ServerConfigurationFeatureGroupsService.js';

class Administration extends Context.Service<Administration>()('cloudbeaver/Administration', {
  make: Effect.gen(function* acquireAdministration() {
    const { registration, notifications } = yield* ProductUI;
    const { router, screens, registry } = yield* ProductRouting;
    const { storage } = yield* ProductAuthentication;
    const { config } = yield* ProductSession;
    const { grants, permissions } = yield* ProductServer;
    const administration = registration.acquire(administrationLayer, Context.empty());
    const items = Context.get(administration, AdministrationRegistry);
    const presentation = Context.get(administration, AdministrationPresentation);
    const service = new AdministrationItemService(items, Context.get(administration, AdministrationActivation), presentation.signals);
    const screen = new AdministrationScreenService(
      grants,
      permissions,
      screens,
      service,
      storage.storage,
      config,
      notifications,
      items,
      presentation.navigationItems,
      registry && registry.routeChange === screens.routeChange
        ? inputs => {
            registration.acquire(
              administrationScreenRouteLayer,
              Context.make(ScreenRegistry, registry).pipe(Context.add(AdministrationScreenRouteInputs, inputs)),
            );
          }
        : undefined,
      check => registerAdministrationPermissionUpdates(registration, grants.onDataUpdate, check),
      retain => registerAdministrationScreenStorage(registration, retain),
      Context.get(registration.acquire(AdministrationScreenEvents.layer, Context.empty()), AdministrationScreenEvents),
    );

    const wizard = new ConfigurationWizardService(service, screen, notifications, presentation.readUniqueWizardItems);
    const groups = new ServerConfigurationFeatureGroupsService(
      Context.get(registration.acquire(ServerConfigurationFeatureGroups.layer, Context.empty()), ServerConfigurationFeatureGroups),
    );

    const wizardScreen = new ConfigurationWizardScreenService(screen, screens, config, wizard);
    yield* Effect.addFinalizer(() => Effect.sync(() => wizardScreen[Symbol.dispose]()));
    const route = registry
      ? {
          register() {
            registration.acquire(
              configurationWizardRouteLayer,
              Context.make(ScreenRegistry, registry).pipe(
                Context.add(ConfigurationWizardRouteInputs, {
                  administrationScreen: screen,
                  serverConfig: config,
                  wizard,
                  isRouterActive: () => router.active,
                }),
              ),
            );
          },
          load() {},
        }
      : wizardScreen;

    return { service, screen, wizard, groups, wizardScreen, route, registration };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireAdministrationScreen(services?: ApplicationServices): Administration['Service'] | undefined {
  const ui = productUI(services);

  if (!ui || !services) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ProductRouting, Context.getUnsafe(services, ProductRouting)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
  );

  return Context.get(ui.registration.acquire(Administration.layer, inputs), Administration);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-administration',
  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const admin = acquireAdministrationScreen(services);

    if (registerBootstrapSlot && admin) {
      serviceCollection
        .addTransient(AdministrationItemService, value(admin.service))
        .addTransient(AdministrationScreenService, value(admin.screen))
        .addTransient(ConfigurationWizardService, value(admin.wizard))
        .addTransient(ConfigurationWizardScreenService, value(admin.wizardScreen))
        .addTransient(ServerConfigurationFeatureGroupsService, value(admin.groups));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => admin.route);
    } else {
      serviceCollection
        .addSingleton(AdministrationItemService)
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(ConfigurationWizardScreenService))
        .addSingleton(ServerConfigurationFeatureGroupsService)
        .addSingleton(ConfigurationWizardService)
        .addSingleton(ConfigurationWizardScreenService)
        .addSingleton(AdministrationScreenService);
    }
  },
});
