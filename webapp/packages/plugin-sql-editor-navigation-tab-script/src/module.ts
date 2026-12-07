/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  Dependency,
  ModuleRegistry,
  type IServiceProvider,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ApplicationSettingsRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationSettingsRegistration.js';
import { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { Context } from 'effect';

import { ResourceSqlDataSourceBootstrap } from './ResourceSqlDataSourceBootstrap.js';
import { SqlEditorTabResourceService } from './SqlEditorTabResourceService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ResourceEditorSettingsRegistrationInputs, resourceEditorSettingsRegistrationLayer } from './ResourceEditorSettingsRegistration.js';
import { ResourceEditorSettingsService } from './ResourceEditorSettingsService.js';

function activateResourceEditorSettings(provider: IServiceProvider) {
  const settingsProviderService = provider.getService(SettingsProviderService);
  const settingsManagerService = provider.getService(SettingsManagerService);
  const [registration] = provider.getServices(ApplicationSettingsRegistration);

  if (registration) {
    registration.acquire(
      resourceEditorSettingsRegistrationLayer,
      Context.make(ResourceEditorSettingsRegistrationInputs, { settingsProviderService, settingsManagerService }),
    );

    return registration;
  }

  return ResourceEditorSettingsService.activate(settingsProviderService, settingsManagerService);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-navigation-tab-script',

  configure: (serviceCollection, registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerAfterBootstrap) {
      registerAfterBootstrap(provider => {
        const settingsProviderService = provider.getService(SettingsProviderService);
        const settingsManagerService = provider.getService(SettingsManagerService);
        const registration = provider.getService(ApplicationSettingsRegistration);

        registration.acquire(
          resourceEditorSettingsRegistrationLayer,
          Context.make(ResourceEditorSettingsRegistrationInputs, { settingsProviderService, settingsManagerService }),
        );
      });
    } else {
      serviceCollection.addSingleton(Dependency, activateResourceEditorSettings);
    }

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(ResourceSqlDataSourceBootstrap).addSingleton(PluginBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(ResourceSqlDataSourceBootstrap));
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, ResourceSqlDataSourceBootstrap)
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, LocaleService);
    }

    serviceCollection.addSingleton(SqlEditorTabResourceService);
  },
});
