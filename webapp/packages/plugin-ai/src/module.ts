/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  type IServiceProvider,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';

import { AIEngineCatalogAccess } from './AIEngineCatalogAccess.js';
import { AISettingsResource } from './AISettingsResource.js';

class AISettingsBootstrap extends Bootstrap {
  constructor(private readonly aiSettingsResource: AISettingsResource) {
    super();
  }

  override register(): void {
    this.aiSettingsResource.observe();
  }
}

export class AIConfiguration extends Context.Service<AIConfiguration>()('cloudbeaver/AIConfiguration', {
  make: Effect.gen(function* acquireAI() {
    const { effects, expiry, workspaceEvents } = yield* ProductSession;
    const engines = new AIEngineCatalogAccess(effects, expiry);
    const settings = new AISettingsResource(effects, expiry, workspaceEvents);
    yield* Effect.addFinalizer(() => Effect.sync(() => engines[Symbol.dispose]()));
    yield* Effect.addFinalizer(() => Effect.sync(() => settings[Symbol.dispose]()));

    return { engines, settings, bootstrap: new AISettingsBootstrap(settings) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireAIConfiguration(services?: ApplicationServices): AIConfiguration['Service'] | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

  if (!registration || !services) {
    return undefined;
  }

  return Context.get(
    registration.acquire(AIConfiguration.layer, Context.make(ProductSession, Context.getUnsafe(services, ProductSession))),
    AIConfiguration,
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const createAISettingsBootstrap = (provider: IServiceProvider) => new AISettingsBootstrap(provider.getService(AISettingsResource));

    const ai = acquireAIConfiguration(services);

    if (registerBootstrapSlot && ai) {
      serviceCollection.addTransient(AIEngineCatalogAccess, value(ai.engines)).addTransient(AISettingsResource, value(ai.settings));
      registerBootstrapSlot(() => ai.engines);
      registerBootstrapSlot(() => ai.bootstrap);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, proxy(AIEngineCatalogAccess)).addSingleton(Bootstrap, createAISettingsBootstrap);
    }

    serviceCollection.addSingleton(AIEngineCatalogAccess).addSingleton(AISettingsResource);
  },
});
