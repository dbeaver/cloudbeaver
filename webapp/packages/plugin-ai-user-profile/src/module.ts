/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { AppAuthentication } from '@cloudbeaver/core-authentication';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, Dependency, factory, IServiceProvider, LegacyServices, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerConfiguration } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppOptionsPanel, FormState } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { AIProfiles, aiProfilesLayer } from '@cloudbeaver/plugin-ai-profiles/module';
import { UserProfilePanels, userProfilePanelsLayer } from '@cloudbeaver/plugin-user-profile/module';

import { AIUserProfileBootstrap } from './AIUserProfileBootstrap.js';
import { AIProfileCredentialsFormTabBootstrap } from './AIProfileCredentialsForm/AIProfileCredentialsFormTabBootstrap.js';
import { AIProfileCredentialsPanelService } from './AIProfileCredentialsPanelService.js';
import { AIProfilesSettingsService } from './AIProfilesSettingsService.js';
import { LocaleService } from './LocaleService.js';

export class AIUserProfileStartup extends Context.Service<AIUserProfileStartup, {
  readonly settings: Effect.Effect<AIProfilesSettingsService>;
  readonly panel: Effect.Effect<AIProfileCredentialsPanelService>;
  readonly credentials: Effect.Effect<AIProfileCredentialsFormTabBootstrap>;
  readonly locale: LocaleService;
  readonly profile: Effect.Effect<AIUserProfileBootstrap>;
}>()('@cloudbeaver/plugin-ai-user-profile/AIUserProfileStartup') {
  static readonly layer = Layer.effect(
    AIUserProfileStartup,
    Effect.gen(function* makeAIUserProfileStartup() {
      const providers = yield* SettingsProviders;
      const localization = yield* Localization;
      const notifications = yield* Notifications;
      const options = yield* AppOptionsPanel;
      const panels = yield* UserProfilePanels;
      const legacy = yield* LegacyServices;
      const dialogs = yield* CommonDialogs;
      const authentication = yield* AppAuthentication;
      const configuration = yield* ServerConfiguration;
      const profiles = yield* AIProfiles;
      const scope = yield* Effect.scope;

      const settings = yield* Effect.cached(Effect.sync(() => new AIProfilesSettingsService(providers)));
      const panel = yield* Effect.cached(Effect.acquireRelease(
        Effect.gen(function* makeAIProfileCredentialsPanel() {
          const notificationService = yield* notifications.service;
          const optionsPanel = yield* options.service;
          const profileTabs = yield* panels.tabs;
          return new AIProfileCredentialsPanelService(
            localization, notificationService, optionsPanel, profileTabs, (form, data) => new FormState(legacy.getService(IServiceProvider), form, data), dialogs,
          );
        }),
        service => Effect.promise(() => service.release()),
      ).pipe(Scope.provide(scope)));

      return AIUserProfileStartup.of({
        settings,
        panel,
        credentials: yield* Effect.cached(Effect.map(panel, service => new AIProfileCredentialsFormTabBootstrap(service))),
        locale: new LocaleService(localization),
        profile: yield* Effect.cached(Effect.gen(function* makeAIUserProfileBootstrap() {
          const tabs = yield* panels.tabs;
          const resource = yield* profiles.resource;
          const preferences = yield* settings;
          return new AIUserProfileBootstrap(tabs, authentication, configuration, resource, preferences);
        })),
      });
    }),
  );
}

export const aiUserProfileLayer = AIUserProfileStartup.layer.pipe(Layer.provide(Layer.mergeAll(
    settingsServicesLayer, Localization.layer, notificationsLayer, optionsPanelLayer, userProfilePanelsLayer, CommonDialogs.layer, authenticationLayer, coreRootLayer, aiProfilesLayer,
)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-user-profile',
  effectLayer: aiUserProfileLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(AIProfilesSettingsService))
      .addSingleton(AIProfilesSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIUserProfileStartup).settings), App))
      .addSingleton(AIProfileCredentialsPanelService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIUserProfileStartup).panel), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIUserProfileStartup).credentials), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AIUserProfileStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIUserProfileStartup).profile), App));
  },
});
