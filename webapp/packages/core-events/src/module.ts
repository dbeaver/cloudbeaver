/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { createProductSettings } from '@cloudbeaver/core-settings/module';
import { Context } from 'effect';

import {
  type IServiceCollection,
  type ApplicationServices,
  value,
  Bootstrap,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { NotificationService } from './NotificationService.js';
import { registerLocale } from './LocaleService.js';
import { ExceptionsCatcherService } from './ExceptionsCatcherService.js';
import { EventsSettingsService } from './EventsSettingsService.js';

export function createProductEvents(settings: ReturnType<typeof createProductSettings>): {
  eventsSettings: EventsSettingsService;
  notifications: NotificationService;
  exceptions: ExceptionsCatcherService;
} {
  const eventsSettings = new EventsSettingsService(settings.provider, settings.manager);
  const notifications = new NotificationService(eventsSettings);

  return { eventsSettings, notifications, exceptions: new ExceptionsCatcherService(notifications) };
}

export class ProductEvents extends Context.Service<ProductEvents, ReturnType<typeof createProductEvents>>()('cloudbeaver/ProductEvents') {}

export function bindProductEvents(services: IServiceCollection, source: ReturnType<typeof createProductEvents>): void {
  services
    .addTransient(EventsSettingsService, value(source.eventsSettings))
    .addTransient(NotificationService, value(source.notifications))
    .addTransient(ExceptionsCatcherService, value(source.exceptions));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-events',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const events = services && Context.getOrUndefined(services, ProductEvents);

    if (registerBootstrapSlot && events) {
      registerBootstrapSlot(() => events.exceptions);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => events.eventsSettings);
    } else {
      serviceCollection
        .addTransient(Bootstrap, proxy(ExceptionsCatcherService))
        .addSingleton(Bootstrap, registerLocale)
        .addTransient(Bootstrap, proxy(EventsSettingsService));
    }

    if (!serviceCollection.getDescriptors(EventsSettingsService).length) {
      serviceCollection.addSingleton(ExceptionsCatcherService).addSingleton(EventsSettingsService).addSingleton(NotificationService);
    }
  },
});
