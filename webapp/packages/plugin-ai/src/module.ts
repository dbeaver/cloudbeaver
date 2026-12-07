/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  type IServiceProvider,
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

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    const createAISettingsBootstrap = (provider: IServiceProvider) => new AISettingsBootstrap(provider.getService(AISettingsResource));

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(AISettingsBootstrap, createAISettingsBootstrap);
      registerBootstrapSlot(provider => provider.getService(AIEngineCatalogAccess));
      registerBootstrapSlot(provider => provider.getService(AISettingsBootstrap));
    } else {
      serviceCollection.addSingleton(Bootstrap, proxy(AIEngineCatalogAccess)).addSingleton(Bootstrap, createAISettingsBootstrap);
    }

    serviceCollection.addSingleton(AIEngineCatalogAccess).addSingleton(AISettingsResource);
  },
});
