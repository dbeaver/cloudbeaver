/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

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
import { LocalizationService } from './LocalizationService.js';
import { Context } from 'effect';

export class ApplicationLocalization extends Context.Service<ApplicationLocalization, LocalizationService>()('cloudbeaver/ApplicationLocalization') {}

export function bindLocalizationService(services: IServiceCollection, source: LocalizationService): void {
  services.addTransient(LocalizationService, value(source));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-localization',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const localization = services && Context.getOrUndefined(services, ApplicationLocalization);

    if (registerBootstrapSlot && localization) {
      registerBootstrapSlot(() => localization);
    } else {
      serviceCollection.addTransient(Bootstrap, proxy(LocalizationService));
    }

    if (!serviceCollection.getDescriptors(LocalizationService).length) {
      serviceCollection.addSingleton(LocalizationService);
    }
  },
});
