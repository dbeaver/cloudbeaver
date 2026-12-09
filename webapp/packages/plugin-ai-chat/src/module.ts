/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ActiveUser, UserConfigurationPersistence, UserDataRegistry } from '@cloudbeaver/core-authentication';
import { authenticationLayer, userConfigurationPersistenceLayer, userDataLayer } from '@cloudbeaver/core-authentication/module';
import { ConnectionInfo, ConnectionManagement } from '@cloudbeaver/core-connections';
import { connectionInfoLayer, connectionManagementLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { NavNodeManagement } from '@cloudbeaver/core-navigation-tree';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { ActiveProjects } from '@cloudbeaver/core-projects';
import { activeProjectsLayer } from '@cloudbeaver/core-projects/module';
import { ServerConfiguration, SessionEvents } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppRightSidebar } from '@cloudbeaver/core-ui';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { ConnectionSchemaSelection, connectionSchemaSelectionLayer } from '@cloudbeaver/plugin-datasource-context-switch/module';
import { NavigationTabRegistry } from '@cloudbeaver/plugin-navigation-tabs';
import { navigationTabsLayer } from '@cloudbeaver/plugin-navigation-tabs/module';
import { SqlDataSources, SqlEditorOperations, SqlEditorPermissions } from '@cloudbeaver/plugin-sql-editor';
import { sqlEditorServicesLayer } from '@cloudbeaver/plugin-sql-editor/module';
import { SqlEditorNavigation, sqlEditorNavigationLayer } from '@cloudbeaver/plugin-sql-editor-navigation-tab/module';

import { LocaleService } from './LocaleService.js';
import { AIChatTabService } from './AIChatTabService.js';
import { AIChatSettingsService } from './AIChatSettingsService.js';
import { AIChatService } from './AIChat/AIChatService.js';
import { AIChatServiceBootstrap } from './AIChatServiceBootstrap.js';
import { AIChatMessageActionsService } from './AIChat/AIChatMessage/AIChatMessageActionsService.js';
import { AIChatMessageEventHandler } from './AIChat/AIChatMessage/AIChatMessageEventHandler.js';
import { AIChatMessagesResource } from './AIChat/AIChatMessage/AIChatMessagesResource.js';
import { AIChatMessageService } from './AIChat/AIChatMessage/AIChatMessageService.js';
import { AIChatConversationsService } from './AIChat/AIChatConversation/AIChatConversationsService.js';
import { AIChatConversationsResource } from './AIChat/AIChatConversation/AIChatConversationsResource.js';
import { AIChatContextService } from './AIChat/AIChatContext/AIChatContextService.js';
import { AIChatConversationMetricsResource } from './AIChat/AIChatConversation/AIChatConversationMetricsResource.js';
import { AIChatFunctionsService } from './AIChatFunctionsService.js';
import { AIChatFunctionRegistryService } from './AIChatFunctionRegistryService.js';
import { AIFunctionsResource } from './AIFunctionsResource.js';
import { AIChatAttachmentsService } from './AIChatAttachments/AIChatAttachmentsService.js';
import { AIChatAttachmentsPasteService } from './AIChatAttachments/AIChatAttachmentsPasteService.js';
import { AIChatAttachmentsImageHandlerService } from './AIChatAttachmentsHandlers/AIChatAttachmentsImageHandler/AIChatAttachmentsImageHandlerService.js';
import { AIChatInputService } from './AIChat/AIChatInput/AIChatInputService.js';

export class AIChat extends Context.Service<AIChat, {
  readonly locale: LocaleService;
  readonly startup: Effect.Effect<AIChatServiceBootstrap>;
  readonly context: Effect.Effect<AIChatContextService>;
  readonly tab: Effect.Effect<AIChatTabService>;
  readonly settings: Effect.Effect<AIChatSettingsService>;
  readonly service: Effect.Effect<AIChatService>;
  readonly messageActions: Effect.Effect<AIChatMessageActionsService>;
  readonly events: Effect.Effect<AIChatMessageEventHandler>;
  readonly messages: Effect.Effect<AIChatMessagesResource>;
  readonly messageService: Effect.Effect<AIChatMessageService>;
  readonly conversations: Effect.Effect<AIChatConversationsService>;
  readonly conversationResource: Effect.Effect<AIChatConversationsResource>;
  readonly metrics: Effect.Effect<AIChatConversationMetricsResource>;
  readonly functions: Effect.Effect<AIChatFunctionsService>;
  readonly functionRegistry: Effect.Effect<AIChatFunctionRegistryService>;
  readonly attachments: Effect.Effect<AIChatAttachmentsService>;
  readonly paste: Effect.Effect<AIChatAttachmentsPasteService>;
  readonly input: Effect.Effect<AIChatInputService>;
  readonly imageHandler: Effect.Effect<AIChatAttachmentsImageHandlerService>;
  readonly functionCatalog: Effect.Effect<AIFunctionsResource>;
}>()('@cloudbeaver/plugin-ai-chat/AIChat') {
  static readonly layer = Layer.effect(
    AIChat,
    Effect.gen(function* makeAIChat() {
      const localization = yield* Localization;
      const providers = yield* SettingsProviders;
      const graphQL = yield* GraphQLTransport;
      const config = yield* ServerConfiguration;
      const source = yield* SessionEvents;
      const user = yield* ActiveUser;
      const schemaSelection = yield* ConnectionSchemaSelection;
      const activeProjects = yield* ActiveProjects;
      const users = yield* UserDataRegistry;
      const persistence = yield* UserConfigurationPersistence;
      const connections = yield* ConnectionInfo;
      const management = yield* ConnectionManagement;
      const navigationTabs = yield* NavigationTabRegistry;
      const sqlSources = yield* SqlDataSources;
      const sqlEditor = yield* SqlEditorOperations;
      const sqlNavigation = yield* SqlEditorNavigation;
      const sqlPermissions = yield* SqlEditorPermissions;
      const nodeManagement = yield* NavNodeManagement;
      const dialogs = yield* CommonDialogs;
      const notifications = yield* Notifications;
      const sidebar = yield* AppRightSidebar;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const scope = yield* Effect.scope;

      function scoped<A>(acquire: Effect.Effect<A>, release: (service: A) => void) {
        return Effect.cached(Effect.acquireRelease(acquire, service => Effect.sync(() => release(service))).pipe(Scope.provide(scope)));
      }

      const settings = yield* Effect.cached(Effect.sync(() => new AIChatSettingsService(providers)));
      const functionCatalog = yield* scoped(Effect.sync(() => new AIFunctionsResource(graphQL, config)), resource => resource.releaseListeners());
      const functionRegistry = yield* Effect.cached(Effect.map(functionCatalog, resource => new AIChatFunctionRegistryService(resource)));
      const events = yield* scoped(Effect.sync(() => new AIChatMessageEventHandler(source)), handler => source.onInit.removeNext(handler.onInit));
      const conversationResource = yield* scoped(
        Effect.sync(() => new AIChatConversationsResource(graphQL, user)), resource => resource.releaseListeners(),
      );
      const messages = yield* scoped(Effect.gen(function* makeMessages() {
        const eventHandler = yield* events;
        const registry = yield* functionRegistry;
        const resource = yield* conversationResource;
        return new AIChatMessagesResource(graphQL, localization, eventHandler, registry, resource, user);
      }), resource => resource.releaseListeners());
      const context = yield* scoped(Effect.gen(function* makeChatContext() {
        const schema = yield* schemaSelection;
        const projects = yield* activeProjects.service;
        const userData = yield* users.service;
        const storage = yield* persistence.storage;
        const connectionInfo = yield* connections.resource;
        const tabs = yield* navigationTabs;
        return new AIChatContextService(schema, user, projects, userData, storage, connectionInfo, tabs, sqlSources);
      }), service => service.dispose());
      const service = yield* Effect.cached(Effect.gen(function* makeChatService() {
        const userData = yield* users.service;
        const chatContext = yield* context;
        const preferences = yield* settings;
        const storage = yield* persistence.storage;
        return new AIChatService(config, userData, chatContext, preferences, storage);
      }));
      const conversations = yield* scoped(Effect.gen(function* makeConversations() {
        const chatContext = yield* context;
        const resource = yield* conversationResource;
        const messageResource = yield* messages;
        const chat = yield* service;
        const notificationService = yield* notifications.service;
        return new AIChatConversationsService(chatContext, resource, messageResource, chat, notificationService);
      }), service => service.dispose());
      const messageService = yield* Effect.cached(Effect.gen(function* makeMessageService() {
        const messageResource = yield* messages;
        const resource = yield* conversationResource;
        const manager = yield* management.service;
        return new AIChatMessageService(messageResource, resource, dialogs, localization, manager);
      }));
      const input = yield* scoped(Effect.gen(function* makeChatInput() {
        const conversationService = yield* conversations;
        const message = yield* messageService;
        const resource = yield* conversationResource;
        return new AIChatInputService(conversationService, message, user, resource);
      }), service => service.releaseListeners());
      const attachments = yield* scoped(Effect.gen(function* makeChatAttachments() {
        const notificationService = yield* notifications.service;
        const chatInput = yield* input;
        const message = yield* messageService;
        return new AIChatAttachmentsService(notificationService, chatInput, message);
      }), service => service.releaseListeners());
      const paste = yield* scoped(Effect.gen(function* makeChatPaste() {
        const chatInput = yield* input;
        const attachmentService = yield* attachments;
        return new AIChatAttachmentsPasteService(chatInput, attachmentService);
      }), service => service.releaseListeners());
      const imageHandler = yield* Effect.cached(Effect.map(attachments, service => new AIChatAttachmentsImageHandlerService(service, localization)));
      const functions = yield* Effect.cached(Effect.gen(function* makeChatFunctions() {
        const nodes = yield* nodeManagement;
        const registry = yield* functionRegistry;
        const chatContext = yield* context;
        const navigator = yield* sqlNavigation;
        const conversationService = yield* conversations;
        const resource = yield* conversationResource;
        return new AIChatFunctionsService(nodes, registry, chatContext, navigator, conversationService, localization, resource);
      }));
      const tab = yield* Effect.cached(Effect.gen(function* makeChatTab() {
        const chat = yield* service;
        const catalog = yield* functionCatalog;
        return new AIChatTabService(sidebar, chat, catalog);
      }));

      return AIChat.of({
        locale: new LocaleService(localization), context, tab, settings, service, events, messages, messageService, conversations,
        conversationResource, functions, functionRegistry, attachments, paste, input, imageHandler, functionCatalog,
        messageActions: yield* Effect.cached(Effect.gen(function* makeMessageActions() {
          const editor = yield* sqlEditor.service;
          const tabs = yield* navigationTabs;
          const navigator = yield* sqlNavigation;
          const chatContext = yield* context;
          const resource = yield* conversationResource;
          const notificationService = yield* notifications.service;
          return new AIChatMessageActionsService(editor, tabs, navigator, chatContext, resource, notificationService, sqlSources, localization, dialogs, {
            isScriptExecutionEnabled: key => Effect.runSync(sqlPermissions.isScriptExecutionEnabled(key)),
          });
        })),
        metrics: yield* scoped(Effect.gen(function* makeConversationMetrics() {
          const messageResource = yield* messages;
          const resource = yield* conversationResource;
          return new AIChatConversationMetricsResource(graphQL, messageResource, resource);
        }), resource => resource.releaseListeners()),
        startup: yield* Effect.cached(Effect.gen(function* makeChatStartup() {
          const chat = yield* service;
          const tabs = yield* navigationTabs;
          const chatTab = yield* tab;
          const chatFunctions = yield* functions;
          const attachmentService = yield* attachments;
          const pasteService = yield* paste;
          const images = yield* imageHandler;
          return new AIChatServiceBootstrap(menus, actions, chat, user, sqlSources, tabs, chatTab, chatFunctions, attachmentService, pasteService, images);
        })),
      });
    }),
  );
}

export const aiChatLayer = AIChat.layer.pipe(Layer.provide(Layer.mergeAll(
  Localization.layer, settingsServicesLayer, coreRootLayer, authenticationLayer, connectionSchemaSelectionLayer, activeProjectsLayer, userDataLayer, userConfigurationPersistenceLayer, connectionInfoLayer, connectionManagementLayer, navigationTabsLayer, sqlEditorServicesLayer, sqlEditorNavigationLayer, navNodeManagementLayer, CommonDialogs.layer, notificationsLayer, AppRightSidebar.layer, actionsAndMenusLayer,
)));

function chatService<A>(select: (chat: AIChat['Service']) => Effect.Effect<A>) {
  return factory(app => app.getEffectRuntime().runSync(select(app.getEffectService(AIChat))), App);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-chat',
  effectLayer: aiChatLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(AIChat).locale, App))
      .addSingleton(Bootstrap, chatService(chat => chat.startup))
      .addSingleton(Bootstrap, proxy(AIChatContextService))
      .addSingleton(Dependency, proxy(AIChatSettingsService))
      .addSingleton(Dependency, proxy(AIChatMessagesResource))
      .addSingleton(Dependency, proxy(AIChatConversationsResource))
      .addSingleton(AIChatContextService, chatService(chat => chat.context))
      .addSingleton(AIChatTabService, chatService(chat => chat.tab))
      .addSingleton(AIChatSettingsService, chatService(chat => chat.settings))
      .addSingleton(AIChatService, chatService(chat => chat.service))
      .addSingleton(AIChatMessageActionsService, chatService(chat => chat.messageActions))
      .addSingleton(AIChatMessageEventHandler, chatService(chat => chat.events))
      .addSingleton(AIChatMessagesResource, chatService(chat => chat.messages))
      .addSingleton(AIChatMessageService, chatService(chat => chat.messageService))
      .addSingleton(AIChatConversationsService, chatService(chat => chat.conversations))
      .addSingleton(AIChatConversationsResource, chatService(chat => chat.conversationResource))
      .addSingleton(AIChatConversationMetricsResource, chatService(chat => chat.metrics))
      .addSingleton(AIChatFunctionsService, chatService(chat => chat.functions))
      .addSingleton(AIChatFunctionRegistryService, chatService(chat => chat.functionRegistry))
      .addSingleton(AIChatAttachmentsService, chatService(chat => chat.attachments))
      .addSingleton(AIChatAttachmentsPasteService, chatService(chat => chat.paste))
      .addSingleton(AIChatInputService, chatService(chat => chat.input))
      .addSingleton(AIChatAttachmentsImageHandlerService, chatService(chat => chat.imageHandler))
      .addSingleton(AIFunctionsResource, chatService(chat => chat.functionCatalog));
  },
});
