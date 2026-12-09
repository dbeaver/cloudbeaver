/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ActiveUser } from '@cloudbeaver/core-authentication';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Localization } from '@cloudbeaver/core-localization';
import { AppOptionsPanel } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { TopNavigation } from '@cloudbeaver/plugin-top-app-bar';

import { UserProfileTabsService } from './UserProfileTabsService.js';
import { UserProfileOptionsPanelService } from './UserProfileOptionsPanelService.js';
import { UserProfileFormInfoPartBootstrap } from './UserProfileForm/UserInfoPart/UserProfileFormInfoPartBootstrap.js';
import { UserProfileFormAuthenticationPartBootstrap } from './UserProfileForm/UserAuthenticationPart/UserProfileFormAuthenticationPartBootstrap.js';
import { UserProfileFormAuthenticationService } from './UserProfileForm/UserAuthenticationPart/UserProfileFormAuthenticationService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

export class UserProfilePanels extends Context.Service<UserProfilePanels, {
  readonly options: Effect.Effect<UserProfileOptionsPanelService>;
  readonly tabs: Effect.Effect<UserProfileTabsService>;
}>()('@cloudbeaver/plugin-user-profile/UserProfilePanels') {
  static readonly layer = Layer.effect(
    UserProfilePanels,
    Effect.gen(function* makeUserProfilePanels() {
      const optionsPanel = yield* AppOptionsPanel;
      const user = yield* ActiveUser;
      const scope = yield* Effect.scope;

      const options = yield* Effect.cached(Effect.acquireRelease(
        Effect.map(optionsPanel.service, panel => new UserProfileOptionsPanelService(panel, user)),
        panel => Effect.sync(() => panel.releaseListeners()),
      ).pipe(Scope.provide(scope)));

      const tabs = yield* Effect.cached(Effect.acquireRelease(
        Effect.map(options, panel => new UserProfileTabsService(panel)),
        service => Effect.sync(() => service.releaseListeners()),
      ).pipe(Scope.provide(scope)));

      return UserProfilePanels.of({ options, tabs });
    }),
  );
}

export const userProfilePanelsLayer = UserProfilePanels.layer.pipe(Layer.provide(Layer.merge(optionsPanelLayer, authenticationLayer)));

class ProfilePasswordForm extends Context.Service<ProfilePasswordForm, UserProfileFormAuthenticationService>()(
  '@cloudbeaver/plugin-user-profile/ProfilePasswordForm',
) {
  static readonly layer = Layer.sync(ProfilePasswordForm, () => new UserProfileFormAuthenticationService());
}

class UserProfileStartup extends Context.Service<UserProfileStartup, {
  readonly locale: LocaleService;
  readonly menu: PluginBootstrap;
  readonly authentication: Effect.Effect<UserProfileFormAuthenticationPartBootstrap>;
  readonly info: Effect.Effect<UserProfileFormInfoPartBootstrap>;
}>()('@cloudbeaver/plugin-user-profile/UserProfileStartup') {
  static readonly layer = Layer.effect(
    UserProfileStartup,
    Effect.gen(function* makeUserProfileStartup() {
      const localization = yield* Localization;
      const navigation = yield* TopNavigation;
      const panels = yield* UserProfilePanels;
      const user = yield* ActiveUser;
      const form = yield* ProfilePasswordForm;
      const dialogs = yield* CommonDialogs;
      const scope = yield* Effect.scope;

      return UserProfileStartup.of({
        locale: new LocaleService(localization),
        menu: new PluginBootstrap(navigation),
        authentication: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeAuthenticationPart() {
            const tabs = yield* panels.tabs;
            const options = yield* panels.options;
            return new UserProfileFormAuthenticationPartBootstrap(tabs, user, options, form, dialogs);
          }),
          part => Effect.sync(() => part.releaseListeners()),
        ).pipe(Scope.provide(scope))),
        info: yield* Effect.cached(Effect.map(panels.tabs, tabs => new UserProfileFormInfoPartBootstrap(tabs, user))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-user-profile',
  effectLayer: UserProfileStartup.layer.pipe(
    Layer.provideMerge(Layer.merge(userProfilePanelsLayer, ProfilePasswordForm.layer)),
    Layer.provide(Layer.mergeAll(Localization.layer, TopNavigation.layer, authenticationLayer, CommonDialogs.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(UserProfileStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(UserProfileStartup).menu, App))
      .addSingleton(Bootstrap, proxy(UserProfileFormAuthenticationPartBootstrap))
      .addSingleton(Bootstrap, proxy(UserProfileFormInfoPartBootstrap))
      .addSingleton(UserProfileTabsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserProfilePanels).tabs), App))
      .addSingleton(UserProfileOptionsPanelService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserProfilePanels).options), App))
      .addSingleton(UserProfileFormInfoPartBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserProfileStartup).info), App))
      .addSingleton(UserProfileFormAuthenticationPartBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserProfileStartup).authentication), App))
      .addSingleton(UserProfileFormAuthenticationService, factory(app => app.getEffectService(ProfilePasswordForm), App));
  },
});
