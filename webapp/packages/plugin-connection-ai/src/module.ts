/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ConnectionInfo } from '@cloudbeaver/core-connections';
import { connectionInfoLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerConfiguration } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { AIChat, aiChatLayer } from '@cloudbeaver/plugin-ai-chat/module';
import { ConnectionForms, connectionFormsLayer } from '@cloudbeaver/plugin-connections/module';

import { ConnectionInfoAiResource } from './ConnectionInfoAiResource.js';
import { ConnectionInfoAiScopeResource } from './ConnectionInfoAiScopeResource.js';
import { ConnectionAiSettingsService } from './connection-ai-settings/ConnectionAiSettingsService.js';
import { ConnectionFormAiService } from './connection-ai-settings/ConnectionFormAiService.js';
import { ConnectionAiScopeService } from './connection-custom-scope/connection-ai-settings/ConnectionAiScopeService.js';
import { AIChatScopeService } from './connection-custom-scope/ai-chat/AIChatScopeService.js';
import { AIChatConversationScopeResource } from './connection-custom-scope/ai-chat/AIChatConversationScopeResource.js';
import { LocaleService } from './LocaleService.js';
import { PluginBootstrap } from './PluginBootstrap.js';

export class ConnectionAI extends Context.Service<ConnectionAI, {
  readonly resource: Effect.Effect<ConnectionInfoAiResource>;
  readonly scopeResource: Effect.Effect<ConnectionInfoAiScopeResource>;
  readonly form: Effect.Effect<ConnectionFormAiService>;
  readonly chatScope: Effect.Effect<AIChatScopeService>;
  readonly conversationScope: Effect.Effect<AIChatConversationScopeResource>;
  readonly settings: Effect.Effect<ConnectionAiSettingsService>;
  readonly scope: Effect.Effect<ConnectionAiScopeService>;
  readonly startup: Effect.Effect<PluginBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-connection-ai/ConnectionAI') {
  static readonly layer = Layer.effect(
    ConnectionAI,
    Effect.gen(function* makeConnectionAI() {
      const graphQL = yield* GraphQLTransport;
      const configuration = yield* ServerConfiguration;
      const connections = yield* ConnectionInfo;
      const localization = yield* Localization;
      const notifications = yield* Notifications;
      const chat = yield* AIChat;
      const forms = yield* ConnectionForms;
      const dialogs = yield* CommonDialogs;
      const scope = yield* Effect.scope;

      function scoped<A extends { releaseListeners(): void }>(acquire: Effect.Effect<A>) {
        return Effect.cached(Effect.acquireRelease(acquire, service => Effect.sync(() => service.releaseListeners())).pipe(Scope.provide(scope)));
      }

      const resource = yield* scoped(Effect.map(connections.resource, info => new ConnectionInfoAiResource(graphQL, info)));
      const form = yield* Effect.cached(Effect.map(notifications.service, service => new ConnectionFormAiService(localization, service)));
      const formScope = yield* Effect.cached(Effect.map(form, service => new ConnectionAiScopeService(service)));
      const chatScope = yield* Effect.cached(Effect.gen(function* makeChatScope() {
        const conversations = yield* chat.conversations;
        const info = yield* connections.resource;
        return new AIChatScopeService(conversations, info);
      }));
      const settings = yield* scoped(Effect.gen(function* makeConnectionAISettings() {
        const connectionForm = yield* forms;
        const aiSettings = yield* resource;
        const messages = yield* chat.messageService;
        const info = yield* connections.resource;
        return new ConnectionAiSettingsService(connectionForm, configuration, aiSettings, messages, info, dialogs, localization);
      }));

      return ConnectionAI.of({
        resource, form, chatScope, settings, scope: formScope,
        scopeResource: yield* scoped(Effect.gen(function* makeScopeResource() {
          const info = yield* connections.resource;
          const aiSettings = yield* resource;
          return new ConnectionInfoAiScopeResource(graphQL, info, aiSettings);
        })),
        conversationScope: yield* scoped(Effect.map(chat.conversationResource, conversations => new AIChatConversationScopeResource(graphQL, conversations))),
        startup: yield* Effect.cached(Effect.gen(function* makeConnectionAIStartup() {
          const preferences = yield* settings;
          const scopeForChat = yield* chatScope;
          const scopeForForm = yield* formScope;
          return new PluginBootstrap(preferences, scopeForChat, scopeForForm);
        })),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export const connectionAILayer = ConnectionAI.layer.pipe(Layer.provide(Layer.mergeAll(
  coreRootLayer, connectionInfoLayer, Localization.layer, notificationsLayer, aiChatLayer, connectionFormsLayer, CommonDialogs.layer,
)));

function connectionAIService<A>(select: (service: ConnectionAI['Service']) => Effect.Effect<A>) {
  return factory(app => app.getEffectRuntime().runSync(select(app.getEffectService(ConnectionAI))), App);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-ai',
  effectLayer: connectionAILayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(ConnectionInfoAiResource))
      .addSingleton(ConnectionInfoAiResource, connectionAIService(service => service.resource))
      .addSingleton(ConnectionInfoAiScopeResource, connectionAIService(service => service.scopeResource))
      .addSingleton(ConnectionFormAiService, connectionAIService(service => service.form))
      .addSingleton(AIChatScopeService, connectionAIService(service => service.chatScope))
      .addSingleton(AIChatConversationScopeResource, connectionAIService(service => service.conversationScope))
      .addSingleton(ConnectionAiSettingsService, connectionAIService(service => service.settings))
      .addSingleton(ConnectionAiScopeService, connectionAIService(service => service.scope))
      .addSingleton(Bootstrap, connectionAIService(service => service.startup))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionAI).locale, App));
  },
});
