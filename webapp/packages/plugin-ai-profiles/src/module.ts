/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductTransport } from '@cloudbeaver/core-sdk/module';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { AIConfiguration, acquireAIConfiguration } from '@cloudbeaver/plugin-ai/module';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import {
  Bootstrap,
  Dependency,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ApplicationSettingsRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationSettingsRegistration.js';
import { SettingsProviderService } from '@cloudbeaver/core-settings';

import { AIProfileCredentialsService } from './AIProfileCredentials/AIProfileCredentialsService.js';
import { AIProfileAuthorizationService } from './AIProfileCredentials/AIProfileAuthorizationService.js';
import { AIProfileCredentialsFormService } from './AIProfileCredentials/AIProfileCredentialsFormService.js';
import { AIProfilesResource } from './AIProfilesResource.js';
import { activateAIDefaultProfile, AIDefaultProfileRegistration, AIDefaultProfileRegistrationInputs } from './AIDefaultProfileRegistration.js';
import { AIDefaultProfileService } from './AIDefaultProfileService.js';
import { AIProfilesCompatibilityBootstrap } from './Effect/compatibility/AIProfilesCompatibilityBootstrap.js';
import { registerLocale } from './LocaleService.js';

class AIProfiles extends Context.Service<AIProfiles>()('cloudbeaver/AIProfiles', {
  make: Effect.gen(function* acquireProfiles() {
    const { effects, expiry, workspaceEvents, config, settings, tasks } = yield* ProductSession;
    const { registration, dialogs, localization, notifications } = yield* ProductUI;
    const { userResource, auth } = yield* ProductAuthentication;
    const { graphql } = yield* ProductTransport;
    const ai = yield* AIConfiguration;
    const profiles = new AIProfilesResource(graphql, effects, expiry, config, workspaceEvents, userResource, ai.settings);
    const bootstrap = new AIProfilesCompatibilityBootstrap(profiles);
    yield* Effect.addFinalizer(() => Effect.sync(() => bootstrap[Symbol.dispose]()));

    const credentialForm = new AIProfileCredentialsFormService(localization, notifications, profiles, ai.engines);
    const credentials = new AIProfileCredentialsService(dialogs, notifications, profiles, credentialForm);
    const authorization = new AIProfileAuthorizationService(profiles, tasks);
    const defaults = yield* Effect.acquireRelease(
      Effect.sync(() => new AIDefaultProfileService(profiles, userResource, settings.provider)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    return {
      profiles,
      bootstrap,
      engines: ai.engines,
      userResource,
      auth,
      config,
      settings,
      credentialForm,
      credentials,
      authorization,
      defaults,
      registration,
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireAIProfiles(services?: ApplicationServices): AIProfiles['Service'] | undefined {
  const ui = productUI(services);
  const config = acquireAIConfiguration(services);

  if (!ui || !config || !services) {
    return undefined;
  }

  const inputs = Context.make(AIConfiguration, config).pipe(
    Context.add(ProductUI, ui),
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductTransport, Context.getUnsafe(services, ProductTransport)),
  );

  return Context.get(ui.registration.acquire(AIProfiles.layer, inputs), AIProfiles);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-profiles',

  configure: (
    serviceCollection,
    registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ai = acquireAIProfiles(services);

    if (registerBootstrapSlot && registerAfterBootstrap && ai) {
      serviceCollection
        .addTransient(AIProfilesResource, value(ai.profiles))
        .addTransient(AIProfileCredentialsFormService, value(ai.credentialForm))
        .addTransient(AIProfileCredentialsService, value(ai.credentials))
        .addTransient(AIProfileAuthorizationService, value(ai.authorization))
        .addTransient(AIDefaultProfileService, value(ai.defaults));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => ai.bootstrap);
      registerAfterBootstrap(() => {
        ai.defaults.register();
      });

      return;
    }

    serviceCollection
      .addSingleton(Bootstrap, registerLocale)
      .addSingleton(Bootstrap, AIProfilesCompatibilityBootstrap)
      .addSingleton(AIProfilesResource);

    serviceCollection.addSingleton(Dependency, proxy(AIDefaultProfileService));

    serviceCollection
      .addSingleton(AIDefaultProfileService, provider => {
        const inputs = AIDefaultProfileRegistrationInputs.of([
          provider.getService(AIProfilesResource),
          provider.getService(UserInfoResource),
          provider.getService(SettingsProviderService),
        ]);

        const [registration] = provider.getServices(ApplicationSettingsRegistration);

        if (registration) {
          return Context.get(
            registration.acquire(AIDefaultProfileRegistration.layer, Context.make(AIDefaultProfileRegistrationInputs, inputs)),
            AIDefaultProfileRegistration,
          );
        }

        return activateAIDefaultProfile(inputs);
      })
      .addSingleton(AIProfileCredentialsFormService)
      .addSingleton(AIProfileAuthorizationService)
      .addSingleton(AIProfileCredentialsService);
  },
});
