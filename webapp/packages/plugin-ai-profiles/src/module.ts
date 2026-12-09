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
import { App, Bootstrap, Dependency, factory, IServiceProvider, LegacyServices, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { AsyncTasks, ServerConfiguration, WorkspaceConfigurationEvents } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { FormState } from '@cloudbeaver/core-ui';
import { AICatalog, aiCatalogLayer } from '@cloudbeaver/plugin-ai/module';

import { AIProfileCredentialsService } from './AIProfileCredentials/AIProfileCredentialsService.js';
import { AIProfileAuthorizationService } from './AIProfileCredentials/AIProfileAuthorizationService.js';
import { AIProfileCredentialsFormService } from './AIProfileCredentials/AIProfileCredentialsFormService.js';
import { AIProfilesResource } from './AIProfilesResource.js';
import { AIDefaultProfileService } from './AIDefaultProfileService.js';
import { LocaleService } from './LocaleService.js';

export class AIProfiles extends Context.Service<AIProfiles, {
  readonly resource: Effect.Effect<AIProfilesResource>;
  readonly defaultProfile: Effect.Effect<AIDefaultProfileService>;
}>()('@cloudbeaver/plugin-ai-profiles/AIProfiles') {
  static readonly layer = Layer.effect(
    AIProfiles,
    Effect.gen(function* makeAIProfiles() {
      const graphQL = yield* GraphQLTransport;
      const configuration = yield* ServerConfiguration;
      const events = yield* WorkspaceConfigurationEvents;
      const user = yield* ActiveUser;
      const catalog = yield* AICatalog;
      const providers = yield* SettingsProviders;
      const scope = yield* Effect.scope;

      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.map(catalog.settings, settings => new AIProfilesResource(graphQL, configuration, events, user, settings)),
        profiles => Effect.sync(() => profiles.releaseListeners()),
      ).pipe(Scope.provide(scope)));

      const defaultProfile = yield* Effect.cached(Effect.acquireRelease(
        Effect.map(resource, profiles => new AIDefaultProfileService(profiles, user, providers)),
        service => Effect.sync(() => service.releaseListeners()),
      ).pipe(Scope.provide(scope)));

      return AIProfiles.of({ resource, defaultProfile });
    }),
  );
}

export const aiProfilesLayer = AIProfiles.layer.pipe(
  Layer.provide(Layer.mergeAll(coreRootLayer, authenticationLayer, aiCatalogLayer, settingsServicesLayer)),
);

export class AIProfileCredentials extends Context.Service<AIProfileCredentials, {
  readonly form: Effect.Effect<AIProfileCredentialsFormService>;
  readonly authorization: Effect.Effect<AIProfileAuthorizationService>;
  readonly service: Effect.Effect<AIProfileCredentialsService>;
}>()('@cloudbeaver/plugin-ai-profiles/AIProfileCredentials') {
  static readonly layer = Layer.effect(
    AIProfileCredentials,
    Effect.gen(function* makeAIProfileCredentials() {
      const legacy = yield* LegacyServices;
      const localization = yield* Localization;
      const notifications = yield* Notifications;
      const profiles = yield* AIProfiles;
      const tasks = yield* AsyncTasks;
      const dialogs = yield* CommonDialogs;

      const form = yield* Effect.cached(Effect.map(notifications.service, service => new AIProfileCredentialsFormService(
        localization,
        service,
        (form, data) => new FormState(legacy.getService(IServiceProvider), form, data),
      )));

      return AIProfileCredentials.of({
        form,
        authorization: yield* Effect.cached(Effect.map(profiles.resource, resource => new AIProfileAuthorizationService(resource, tasks.legacy))),
        service: yield* Effect.cached(Effect.gen(function* makeAIProfileCredentialsService() {
          const notificationService = yield* notifications.service;
          const resource = yield* profiles.resource;
          const formService = yield* form;
          return new AIProfileCredentialsService(dialogs, notificationService, resource, formService);
        })),
      });
    }),
  );
}

export const aiProfileCredentialsLayer = AIProfileCredentials.layer.pipe(
  Layer.provide(Layer.mergeAll(Localization.layer, notificationsLayer, aiProfilesLayer, coreRootLayer, CommonDialogs.layer)),
);

class AIProfilesLocale extends Context.Service<AIProfilesLocale, LocaleService>()('@cloudbeaver/plugin-ai-profiles/AIProfilesLocale') {
  static readonly layer = Layer.effect(AIProfilesLocale, Effect.map(Localization, localization => new LocaleService(localization)));
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-profiles',
  effectLayer: Layer.mergeAll(aiProfilesLayer, aiProfileCredentialsLayer, AIProfilesLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AIProfilesLocale), App))
      .addSingleton(Dependency, proxy(AIProfilesResource))
      .addSingleton(AIProfilesResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIProfiles).resource), App))
      .addSingleton(Dependency, proxy(AIDefaultProfileService))
      .addSingleton(AIDefaultProfileService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIProfiles).defaultProfile), App))
      .addSingleton(AIProfileCredentialsFormService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIProfileCredentials).form), App))
      .addSingleton(AIProfileAuthorizationService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIProfileCredentials).authorization), App))
      .addSingleton(AIProfileCredentialsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIProfileCredentials).service), App));
  },
});
