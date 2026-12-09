/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, Dependency, factory, IServiceProvider, LegacyServices, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { SessionPermissions } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { AppOptionsPanel, FormState } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { AIAdministration, aiAdministrationLayer } from '@cloudbeaver/plugin-ai-administration/module';

import { AIEnginePropertiesResource } from './AIProfiles/AIEnginePropertiesResource.js';
import { AIProfileFormService } from './AIProfiles/AIProfileForm/AIProfileFormService.js';
import { AIProfileFormTabBootstrap } from './AIProfiles/AIProfileForm/AIProfileFormTabBootstrap.js';
import { AIProfilesAdministrationBootstrap } from './AIProfilesAdministrationBootstrap.js';
import { LocaleService } from './LocaleService.js';

export class AIProfilesAdministration extends Context.Service<AIProfilesAdministration, {
  readonly plugin: Effect.Effect<AIProfilesAdministrationBootstrap>;
  readonly form: Effect.Effect<AIProfileFormService>;
  readonly tab: Effect.Effect<AIProfileFormTabBootstrap>;
  readonly engines: Effect.Effect<AIEnginePropertiesResource>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-ai-profiles-administration/AIProfilesAdministration') {
  static readonly layer = Layer.effect(
    AIProfilesAdministration,
    Effect.gen(function* makeAIProfilesAdministration() {
      const administration = yield* AIAdministration;
      const localization = yield* Localization;
      const notifications = yield* Notifications;
      const options = yield* AppOptionsPanel;
      const legacy = yield* LegacyServices;
      const dialogs = yield* CommonDialogs;
      const graphQL = yield* GraphQLTransport;
      const permissions = yield* SessionPermissions;
      const scope = yield* Effect.scope;

      const form = yield* Effect.cached(Effect.acquireRelease(
        Effect.gen(function* makeProfileForm() {
          const notificationService = yield* notifications.service;
          const optionsPanel = yield* options.service;
          return new AIProfileFormService(
            localization,
            notificationService,
            optionsPanel,
            (service, data) => new FormState(legacy.getService(IServiceProvider), service, data),
            dialogs,
          );
        }),
        service => Effect.promise(() => service.release()),
      ).pipe(Scope.provide(scope)));

      return AIProfilesAdministration.of({
        plugin: yield* Effect.cached(Effect.gen(function* makeProfilesBootstrap() {
          const bootstrap = yield* administration.plugin;
          const tabs = yield* administration.tabs;
          return new AIProfilesAdministrationBootstrap(bootstrap, tabs);
        })),
        form,
        tab: yield* Effect.cached(Effect.map(form, service => new AIProfileFormTabBootstrap(service))),
        engines: yield* Effect.cached(Effect.acquireRelease(
          Effect.sync(() => new AIEnginePropertiesResource(graphQL, permissions)),
          resource => Effect.sync(resource.releaseListeners),
        ).pipe(Scope.provide(scope))),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export const aiProfilesAdministrationLayer = AIProfilesAdministration.layer.pipe(Layer.provide(Layer.mergeAll(
  aiAdministrationLayer, Localization.layer, notificationsLayer, optionsPanelLayer, CommonDialogs.layer, coreRootLayer,
)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-profiles-administration',
  effectLayer: aiProfilesAdministrationLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(AIProfilesAdministrationBootstrap))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIProfilesAdministration).tab), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AIProfilesAdministration).locale, App))
      .addSingleton(Dependency, proxy(AIEnginePropertiesResource))
      .addSingleton(AIProfilesAdministrationBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIProfilesAdministration).plugin), App))
      .addSingleton(AIEnginePropertiesResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIProfilesAdministration).engines), App))
      .addSingleton(AIProfileFormService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIProfilesAdministration).form), App));
  },
});
