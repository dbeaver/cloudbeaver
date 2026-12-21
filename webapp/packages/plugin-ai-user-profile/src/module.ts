/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { acquireUserProfile } from '@cloudbeaver/plugin-user-profile/module';
import { acquireAIProfiles } from '@cloudbeaver/plugin-ai-profiles/module';

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { SettingsProviderService } from '@cloudbeaver/core-settings';

import { AIUserProfileBootstrap } from './AIUserProfileBootstrap.js';
import { AIProfileCredentialsFormTabBootstrap } from './AIProfileCredentialsForm/AIProfileCredentialsFormTabBootstrap.js';
import { AIProfileCredentialsPanelService } from './AIProfileCredentialsPanelService.js';
import { AIProfilesSettingsService } from './AIProfilesSettingsService.js';
import { registerLocale } from './LocaleService.js';

class AIProfilePanel extends Context.Service<AIProfilePanel>()('cloudbeaver/AIProfilePanel', {
  make: (profile: NonNullable<ReturnType<typeof acquireUserProfile>>, ai: NonNullable<ReturnType<typeof acquireAIProfiles>>) =>
    Effect.gen(function* acquirePanel() {
      const { ui, tabs, panel } = profile;
      const settings = yield* Effect.acquireRelease(
        Effect.sync(() => new AIProfilesSettingsService(ai.settings.provider)),
        service => Effect.sync(() => service[Symbol.dispose]()),
      );

      const credentials = new AIProfileCredentialsPanelService(
        ui.localization,
        ui.notifications,
        ui.optionsPanel,
        tabs,
        ai.profiles,
        ai.engines,
        ui.dialogs,
      );

      panel.onSessionReset.addHandler(credentials.resetSession);
      yield* Effect.addFinalizer(() =>
        Effect.promise(async () => {
          panel.onSessionReset.removeHandler(credentials.resetSession);
          await credentials.dispose();
        }),
      );

      return {
        settings,
        credentials,
        form: new AIProfileCredentialsFormTabBootstrap(credentials),
        bootstrap: new AIUserProfileBootstrap(tabs, ai.auth, ai.config, ai.profiles, settings),
      };
    }),
}) {}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-user-profile',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const profile = acquireUserProfile(services);
    const ai = acquireAIProfiles(services);

    if (registerBootstrapSlot && profile && ai) {
      const layer = Layer.effect(AIProfilePanel, AIProfilePanel.make(profile, ai));
      const bindings = Context.get(profile.ui.registration.acquire(layer, Context.empty()), AIProfilePanel);
      serviceCollection
        .addTransient(AIProfileCredentialsPanelService, value(bindings.credentials))
        .addTransient(AIProfilesSettingsService, value(bindings.settings));

      registerBootstrapSlot(() => bindings.form);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => {
        bindings.settings.register();
        return bindings.bootstrap;
      });
    } else {
      serviceCollection
        .addSingleton(AIProfilesSettingsService, provider => {
          const service = new AIProfilesSettingsService(provider.getService(SettingsProviderService));

          service.register();

          return service;
        })
        .addSingleton(AIProfileCredentialsPanelService);

      serviceCollection
        .addSingleton(Bootstrap, AIProfileCredentialsFormTabBootstrap)
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, AIUserProfileBootstrap);
    }
  },
});
