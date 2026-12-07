/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { AIChatConversationsResource, AIChatConversationsService } from '@cloudbeaver/plugin-ai-chat';
import { AIDefaultProfileService, AIProfilesResource } from '@cloudbeaver/plugin-ai-profiles';

import { AIChatConversationProfileService } from './AIChatConversationProfileService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-chat-profiles',
  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    serviceCollection.addSingleton(AIChatConversationProfileService, provider => {
      const service = new AIChatConversationProfileService(
        provider.getService(AIChatConversationsService),
        provider.getService(AIChatConversationsResource),
        provider.getService(AIDefaultProfileService),
        provider.getService(AIProfilesResource),
      );

      try {
        service.register();
      } catch (error) {
        service[Symbol.dispose]();
        throw error;
      }

      return service;
    });

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(PluginBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
    } else {
      serviceCollection.addSingleton(Bootstrap, LocaleService).addSingleton(Bootstrap, PluginBootstrap);
    }
  },
});
