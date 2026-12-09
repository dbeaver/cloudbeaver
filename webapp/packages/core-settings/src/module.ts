/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';

import { UserSettingsResolver, UserSettingsResolverService } from './UserSettingsResolverService.js';
import { CoreSettingsResolver, SettingsResolverService } from './SettingsResolverService.js';
import { SettingsProviders, SettingsProviderService } from './SettingsProviderService.js';
import { SettingsCatalog, SettingsManagerService } from './SettingsManager/SettingsManagerService.js';
import { SettingsLocale } from './LocaleService.js';

export const settingsServicesLayer = Layer.merge(
  SettingsProviders.layer.pipe(Layer.provideMerge(Layer.merge(CoreSettingsResolver.layer, UserSettingsResolver.layer))),
  SettingsCatalog.layer,
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-settings',
  effectLayer: Layer.merge(settingsServicesLayer, SettingsLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SettingsLocale), App))
      .addSingleton(UserSettingsResolverService, factory(app => app.getEffectService(UserSettingsResolver), App))
      .addSingleton(SettingsResolverService, factory(app => app.getEffectService(CoreSettingsResolver), App))
      .addSingleton(SettingsProviderService, factory(app => app.getEffectService(SettingsProviders), App))
      .addSingleton(SettingsManagerService, factory(app => app.getEffectService(SettingsCatalog), App));
  },
});
