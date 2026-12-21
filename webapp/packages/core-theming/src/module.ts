/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { createProductSettings } from '@cloudbeaver/core-settings/module';
import { Context, Effect, Layer } from 'effect';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import {
  type IServiceCollection,
  type ApplicationServices,
  value,
  Bootstrap,
  Dependency,
  ModuleRegistry,
  proxy,
  type IServiceProvider,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { SettingsManagerService } from '@cloudbeaver/core-settings';
import { ThemeSettingsService } from './ThemeSettingsService.js';
import { ThemeSettingsManagementService } from './ThemeSettingsManagementService.js';
import { ThemeSettingsActivation, ThemeSettingsRegistrationInputs, themeSettingsRegistrationLayer } from './ThemeSettingsRegistration.js';
import { ThemeService } from './ThemeService.js';
import { registerLocale } from './LocaleService.js';
import { SystemThemeService } from './SystemThemeService.js';

export class ApplicationTheme extends Context.Service<ApplicationTheme, ThemeService>()('cloudbeaver/ApplicationTheme') {}

export function applicationTheme(services: Context.Context<never>): ThemeService {
  return Context.getUnsafe(services, ApplicationTheme);
}

function activateThemeSettings(provider: IServiceProvider) {
  const themeService = provider.getService(ThemeService);
  const settingsManagerService = provider.getService(SettingsManagerService);
  const [activation] = provider.getServices(ThemeSettingsActivation);

  if (activation) {
    activation.activate({ themeService, settingsManagerService });
    return activation;
  }

  const service = new ThemeSettingsManagementService(themeService, settingsManagerService);

  service.register();

  return service;
}

export function createProductTheme(settings: ReturnType<typeof createProductSettings>): { themeSettings: ThemeSettingsService; theme: ThemeService } {
  const themeSettings = new ThemeSettingsService(settings.provider);
  return { themeSettings, theme: new ThemeService(themeSettings) };
}

export function bindProductTheme(services: IServiceCollection, source: ReturnType<typeof createProductTheme>): void {
  services.addTransient(ThemeSettingsService, value(source.themeSettings)).addTransient(ThemeService, value(source.theme));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-theming',

  configure: (
    serviceCollection,
    registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && registerAfterBootstrap && services && registration) {
      const themeService = Context.getUnsafe(services, ApplicationTheme);
      const { settings } = Context.getUnsafe(services, ProductSession);
      const system = new SystemThemeService(themeService, settings.resolver);
      registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => system.dispose()))), Context.empty());
      serviceCollection.addTransient(SystemThemeService, value(system));
      registerBootstrapSlot(() => themeService);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => system);
      registerAfterBootstrap(() => {
        registration.acquire(
          themeSettingsRegistrationLayer,
          Context.make(ThemeSettingsRegistrationInputs, { themeService, settingsManagerService: settings.manager }),
        );
      });

      return;
    } else {
      serviceCollection
        .addTransient(Bootstrap, proxy(ThemeService))
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(SystemThemeService));
    }

    serviceCollection.addSingleton(Dependency, activateThemeSettings);

    serviceCollection.addSingleton(SystemThemeService);

    if (!serviceCollection.getDescriptors(ThemeSettingsService).length) {
      serviceCollection.addSingleton(ThemeSettingsService).addSingleton(ThemeService);
    }
  },
});
