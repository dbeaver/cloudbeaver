/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { acquireAdministrationConfiguration } from '@cloudbeaver/plugin-administration/module';
import { acquireAIConfiguration, AIConfiguration } from '@cloudbeaver/plugin-ai/module';
import { acquireAIProfiles } from '@cloudbeaver/plugin-ai-profiles/module';
import { registerLocale } from './LocaleService.js';
import { AISettingsService } from './AISettingsService.js';
import { AdministrationAISettingsFormService } from './AISettingsForm/AdministrationAISettingsFormService.js';
import { AIAdministrationBootstrap } from './AIAdministrationBootstrap.js';
import { AIAdministrationTabsService } from './AIAdministrationTabsService.js';
import { AIAdministrationNavigationService } from './AIAdministrationNavigationService.js';

class AIAdministrationInputs extends Context.Service<
  AIAdministrationInputs,
  {
    readonly configuration: NonNullable<ReturnType<typeof acquireAdministrationConfiguration>>;
    readonly profiles: NonNullable<ReturnType<typeof acquireAIProfiles>>['profiles'];
  }
>()('cloudbeaver/AIAdministrationInputs') {}

class AIAdministration extends Context.Service<AIAdministration>()('cloudbeaver/AIAdministration', {
  make: Effect.gen(function* acquireAdministration() {
    const { configuration, profiles } = yield* AIAdministrationInputs;
    const { admin, features } = configuration;
    const { config, effects } = yield* ProductSession;
    const { localization, notifications, dialogs } = yield* ProductUI;
    const ai = yield* AIConfiguration;
    const form = new AdministrationAISettingsFormService(localization, notifications, ai.settings, profiles);
    const settings = yield* Effect.acquireRelease(
      Effect.sync(() => new AISettingsService(form, effects)),
      owner => Effect.promise(() => owner.dispose()),
    );

    const bootstrap = new AIAdministrationBootstrap(admin.service, config, settings, dialogs, features, admin.groups);

    return {
      bootstrap,
      form,
      settings,
      tabs: new AIAdministrationTabsService(bootstrap),
      navigation: new AIAdministrationNavigationService(admin.screen),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireAIAdministration(services?: ApplicationServices): AIAdministration['Service'] | undefined {
  const ui = productUI(services);
  const configuration = acquireAdministrationConfiguration(services);
  const ai = acquireAIConfiguration(services);
  const profiles = acquireAIProfiles(services);

  if (!services || !ui || !configuration || !ai || !profiles) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(AIConfiguration, ai),
    Context.add(AIAdministrationInputs, { configuration, profiles: profiles.profiles }),
  );

  return Context.get(ui.registration.acquire(AIAdministration.layer, inputs), AIAdministration);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owned = acquireAIAdministration(services);

    if (registerBootstrapSlot && owned) {
      serviceCollection
        .addTransient(AIAdministrationBootstrap, value(owned.bootstrap))
        .addTransient(AISettingsService, value(owned.settings))
        .addTransient(AIAdministrationTabsService, value(owned.tabs))
        .addTransient(AdministrationAISettingsFormService, value(owned.form))
        .addTransient(AIAdministrationNavigationService, value(owned.navigation));

      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.tabs);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(AIAdministrationBootstrap))
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(AIAdministrationTabsService));
    }

    serviceCollection
      .addSingleton(AIAdministrationBootstrap)
      .addSingleton(AISettingsService)
      .addSingleton(AIAdministrationTabsService)
      .addSingleton(AdministrationAISettingsFormService)
      .addSingleton(AIAdministrationNavigationService);
  },
});
