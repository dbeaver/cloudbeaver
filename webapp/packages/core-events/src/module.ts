/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';

import { Notifications, NotificationService } from './NotificationService.js';
import { EventsLocale } from './LocaleService.js';
import { ExceptionCapture, ExceptionsCatcherService } from './ExceptionsCatcherService.js';
import { EventPreferences, EventsSettingsService } from './EventsSettingsService.js';

export const notificationsLayer = Notifications.layer.pipe(Layer.provideMerge(EventPreferences.layer), Layer.provide(settingsServicesLayer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-events',
  effectLayer: Layer.merge(
    ExceptionCapture.layer.pipe(Layer.provideMerge(notificationsLayer)),
    EventsLocale.layer.pipe(Layer.provide(Localization.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(ExceptionsCatcherService))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(EventsLocale), App))
      .addSingleton(Dependency, proxy(EventsSettingsService))
      .addSingleton(EventsSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(EventPreferences).service), App))
      .addSingleton(NotificationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(Notifications).service), App))
      .addSingleton(ExceptionsCatcherService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ExceptionCapture)), App));
  },
});
