/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type ApplicationServices, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { acquireUserSettings } from '@cloudbeaver/core-settings-user/module';
import { acquireUserProfile } from '@cloudbeaver/plugin-user-profile/module';
import { Context, Effect, Layer } from 'effect';
import { UserProfileSettingsPluginBootstrap } from './UserProfileSettingsPluginBootstrap.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-user-profile-settings',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const profile = acquireUserProfile(services);

    if (registerBootstrapSlot && services && profile) {
      const { ui, tabs, panel } = profile;
      const { userSettings } = acquireUserSettings(services, ui.registration);
      const hook = new UserProfileSettingsPluginBootstrap(tabs, ui.view.menus, ui.view.actions, panel, userSettings, ui.dialogs);
      ui.registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => hook[Symbol.dispose]()))), Context.empty());
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => hook);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, UserProfileSettingsPluginBootstrap);
    }
  },
});
