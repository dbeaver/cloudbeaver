/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Localization } from '@cloudbeaver/core-localization';
import { UserPreferences, userPreferencesLayer } from '@cloudbeaver/core-settings-user/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { UserProfilePanels, userProfilePanelsLayer } from '@cloudbeaver/plugin-user-profile/module';

import { UserProfileSettingsPluginBootstrap } from './UserProfileSettingsPluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

class ProfileSettingsStartup extends Context.Service<ProfileSettingsStartup, {
  readonly locale: LocaleService;
  readonly settings: Effect.Effect<UserProfileSettingsPluginBootstrap>;
}>()('@cloudbeaver/plugin-user-profile-settings/ProfileSettingsStartup') {
  static readonly layer = Layer.effect(
    ProfileSettingsStartup,
    Effect.gen(function* makeProfileSettingsStartup() {
      const localization = yield* Localization;
      const panels = yield* UserProfilePanels;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const preferences = yield* UserPreferences;
      const dialogs = yield* CommonDialogs;
      const scope = yield* Effect.scope;

      return ProfileSettingsStartup.of({
        locale: new LocaleService(localization),
        settings: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeProfileSettingsBootstrap() {
            const tabs = yield* panels.tabs;
            const options = yield* panels.options;
            const settings = yield* preferences;
            return new UserProfileSettingsPluginBootstrap(tabs, menus, actions, options, settings, dialogs);
          }),
          bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
        ).pipe(Scope.provide(scope))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-user-profile-settings',
  effectLayer: ProfileSettingsStartup.layer.pipe(
    Layer.provide(Layer.mergeAll(Localization.layer, userProfilePanelsLayer, actionsAndMenusLayer, userPreferencesLayer, CommonDialogs.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ProfileSettingsStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ProfileSettingsStartup).settings), App));
  },
});
