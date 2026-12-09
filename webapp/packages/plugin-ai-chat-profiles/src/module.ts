/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { AIChat, aiChatLayer } from '@cloudbeaver/plugin-ai-chat/module';
import { AIProfileCredentials, AIProfiles, aiProfileCredentialsLayer, aiProfilesLayer } from '@cloudbeaver/plugin-ai-profiles/module';

import { AIChatConversationProfileService } from './AIChatConversationProfileService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';

export class AIChatProfiles extends Context.Service<AIChatProfiles, {
  readonly service: Effect.Effect<AIChatConversationProfileService>;
  readonly startup: Effect.Effect<PluginBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-ai-chat-profiles/AIChatProfiles') {
  static readonly layer = Layer.effect(
    AIChatProfiles,
    Effect.gen(function* makeAIChatProfiles() {
      const chat = yield* AIChat;
      const profiles = yield* AIProfiles;
      const credentials = yield* AIProfileCredentials;
      const localization = yield* Localization;
      const scope = yield* Effect.scope;

      const service = yield* Effect.cached(Effect.acquireRelease(
        Effect.gen(function* makeConversationProfileService() {
          const conversations = yield* chat.conversations;
          const resource = yield* chat.conversationResource;
          const defaults = yield* profiles.defaultProfile;
          const profileResource = yield* profiles.resource;
          return new AIChatConversationProfileService(conversations, resource, defaults, profileResource);
        }),
        service => Effect.sync(() => service.releaseListeners()),
      ).pipe(Scope.provide(scope)));

      return AIChatProfiles.of({
        service,
        startup: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeProfileStartup() {
            const conversations = yield* chat.conversations;
            const profileService = yield* service;
            const messages = yield* chat.messageService;
            const credentialService = yield* credentials.service;
            const resource = yield* profiles.resource;
            return new PluginBootstrap(conversations, profileService, messages, credentialService, resource);
          }),
          bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
        ).pipe(Scope.provide(scope))),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export const aiChatProfilesLayer = AIChatProfiles.layer.pipe(
  Layer.provide(Layer.mergeAll(aiChatLayer, aiProfilesLayer, aiProfileCredentialsLayer, Localization.layer)),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-chat-profiles',
  effectLayer: aiChatProfilesLayer,
  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(AIChatConversationProfileService))
      .addSingleton(AIChatConversationProfileService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIChatProfiles).service), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AIChatProfiles).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(AIChatProfiles).startup), App));
  },
});
