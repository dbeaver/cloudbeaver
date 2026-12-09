/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { AdministrationItems, AdministrationScreen, ServerConfigurationFeatureGroups } from '@cloudbeaver/core-administration';
import { administrationScreenLayer } from '@cloudbeaver/core-administration/module';
import { App, Bootstrap, factory, IServiceProvider, LegacyServices, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerConfiguration } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { ServerConfigurationPanels, serverConfigurationPanelsLayer } from '@cloudbeaver/plugin-administration/module';

import { LocaleService } from './LocaleService.js';
import { AISettingsService } from './AISettingsService.js';
import { AdministrationAISettingsFormService } from './AISettingsForm/AdministrationAISettingsFormService.js';
import { AdministrationAISettingsFormState } from './AISettingsForm/AdministrationAISettingsFormState.js';
import { AIAdministrationBootstrap } from './AIAdministrationBootstrap.js';
import { AIAdministrationTabsService } from './AIAdministrationTabsService.js';
import { AIAdministrationNavigationService } from './AIAdministrationNavigationService.js';

export class AIAdministration extends Context.Service<AIAdministration, {
  readonly plugin: Effect.Effect<AIAdministrationBootstrap>;
  readonly locale: LocaleService;
  readonly settings: Effect.Effect<AISettingsService>;
  readonly tabs: Effect.Effect<AIAdministrationTabsService>;
  readonly form: Effect.Effect<AdministrationAISettingsFormService>;
  readonly navigation: Effect.Effect<AIAdministrationNavigationService>;
}>()('@cloudbeaver/plugin-ai-administration/AIAdministration') {
  static readonly layer = Layer.effect(
    AIAdministration,
    Effect.gen(function* makeAIAdministration() {
      const localization = yield* Localization;
      const notifications = yield* Notifications;
      const legacy = yield* LegacyServices;
      const items = yield* AdministrationItems;
      const configuration = yield* ServerConfiguration;
      const dialogs = yield* CommonDialogs;
      const panels = yield* ServerConfigurationPanels;
      const features = yield* ServerConfigurationFeatureGroups;
      const administration = yield* AdministrationScreen;
      const scope = yield* Effect.scope;

      const form = yield* Effect.cached(Effect.map(notifications.service, service => new AdministrationAISettingsFormService(localization, service)));
      const settings = yield* Effect.cached(
        Effect.acquireRelease(
          Effect.map(form, service => new AISettingsService(() => new AdministrationAISettingsFormState(legacy.getService(IServiceProvider), service))),
          service => Effect.sync(() => service.dispose()),
        ).pipe(Scope.provide(scope)),
      );
      const plugin = yield* Effect.cached(Effect.gen(function* makeAIAdministrationBootstrap() {
        const aiSettings = yield* settings;
        const configurationPanel = yield* panels.configuration;
        return new AIAdministrationBootstrap(items, configuration, aiSettings, dialogs, configurationPanel, features);
      }));

      return AIAdministration.of({
        plugin,
        locale: new LocaleService(localization),
        settings,
        tabs: yield* Effect.cached(Effect.map(plugin, bootstrap => new AIAdministrationTabsService(bootstrap))),
        form,
        navigation: yield* Effect.cached(Effect.map(administration, screen => new AIAdministrationNavigationService(screen))),
      });
    }),
  );
}

export const aiAdministrationLayer = AIAdministration.layer.pipe(Layer.provide(Layer.mergeAll(
  Localization.layer, notificationsLayer, administrationScreenLayer, coreRootLayer, CommonDialogs.layer, serverConfigurationPanelsLayer, ServerConfigurationFeatureGroups.layer,
)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-administration',
  effectLayer: aiAdministrationLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(AIAdministrationBootstrap))
      .addSingleton(AIAdministrationBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIAdministration).plugin), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AIAdministration).locale, App))
      .addSingleton(Bootstrap, proxy(AIAdministrationTabsService))
      .addSingleton(AISettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIAdministration).settings), App))
      .addSingleton(AIAdministrationTabsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIAdministration).tabs), App))
      .addSingleton(AdministrationAISettingsFormService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIAdministration).form), App))
      .addSingleton(AIAdministrationNavigationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIAdministration).navigation), App));
  },
});
