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
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { acquireAIChat } from '@cloudbeaver/plugin-ai-chat/module';
import { acquireAIProfiles } from '@cloudbeaver/plugin-ai-profiles/module';
import { AIChatConversationsResource, AIChatConversationsService } from '@cloudbeaver/plugin-ai-chat';
import { AIDefaultProfileService, AIProfilesResource } from '@cloudbeaver/plugin-ai-profiles';

import { AIChatConversationProfileService } from './AIChatConversationProfileService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './LocaleService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-chat-profiles',
  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ai = acquireAIProfiles(services);

    if (services && registerBootstrapSlot && ai) {
      const { conversations, history, message } = acquireAIChat(services);
      const service = new AIChatConversationProfileService(conversations, history, ai.defaults, ai.profiles);
      const bootstrap = new PluginBootstrap(conversations, service, message, ai.credentials, ai.profiles);
      ai.registration.acquire(
        Layer.effectDiscard(
          Effect.gen(function* retainConversationProfiles() {
            yield* Effect.addFinalizer(() => Effect.sync(() => service[Symbol.dispose]()));
            yield* Effect.addFinalizer(() => Effect.sync(() => bootstrap[Symbol.dispose]()));
          }),
        ),
        Context.empty(),
      );

      serviceCollection.addTransient(AIChatConversationProfileService, value(service)).addTransient(PluginBootstrap, value(bootstrap));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => {
        ai.defaults.register();
        service.register();

        return bootstrap;
      });

      return;
    }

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

    serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, PluginBootstrap);
  },
});
