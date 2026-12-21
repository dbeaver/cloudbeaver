/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { productUI } from '@cloudbeaver/core-ui/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductProjects } from '@cloudbeaver/core-projects/module';
import { acquireConnectionSchemas } from '@cloudbeaver/plugin-datasource-context-switch/module';
import { acquireEditorNavigation } from '@cloudbeaver/plugin-sql-editor-navigation-tab/module';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionEventSource } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { SettingsProviderService } from '@cloudbeaver/core-settings';
import { registerLocale } from './LocaleService.js';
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
import { AIChatFunctionsService } from './AIChatFunctionsService.js';
import { AIChatFunctionRegistryService } from './AIChatFunctionRegistryService.js';
import { AIFunctionCatalog } from './AIFunctionCatalog.js';
import { AIChatAttachmentsService } from './AIChatAttachments/AIChatAttachmentsService.js';
import { AIChatAttachmentsPasteService } from './AIChatAttachments/AIChatAttachmentsPasteService.js';
import { AIChatAttachmentsImageHandlerService } from './AIChatAttachmentsHandlers/AIChatAttachmentsImageHandler/AIChatAttachmentsImageHandlerService.js';
import { AIChatInputService } from './AIChat/AIChatInput/AIChatInputService.js';

class ChatInputs extends Context.Service<
  ChatInputs,
  {
    readonly ui: NonNullable<ReturnType<typeof productUI>>;
    readonly editor: ReturnType<typeof acquireEditorNavigation>;
    readonly schemas: NonNullable<ReturnType<typeof acquireConnectionSchemas>>;
  }
>()('cloudbeaver/ChatInputs') {}

class Chat extends Context.Service<Chat>()('cloudbeaver/Chat', {
  make: Effect.gen(function* acquireChat() {
    const { ui, editor, schemas } = yield* ChatInputs;
    const { workspace, navigator, tabs, operations } = editor;
    const { notifications, localization, dialogs } = ui;
    const { userResource, userData, configurationStorage } = yield* ProductAuthentication;
    const { projects } = yield* ProductProjects;
    const { config, effects, settings, sessionEvents, application } = yield* ProductSession;
    const preferences = yield* Effect.acquireRelease(
      Effect.sync(() => new AIChatSettingsService(settings.provider)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );

    preferences.register();
    const context = new AIChatContextService(schemas, userResource, projects, workspace.sources);
    yield* Effect.addFinalizer(() => Effect.sync(() => context[Symbol.dispose]()));
    const chat = new AIChatService(config, userData, context, preferences, configurationStorage);
    const catalog = new AIFunctionCatalog(effects);
    const registry = new AIChatFunctionRegistryService(catalog);
    const events = new AIChatMessageEventHandler(sessionEvents);
    yield* Effect.addFinalizer(() => Effect.sync(() => events[Symbol.dispose]()));
    const history = new AIChatConversationsResource(effects, userResource);
    yield* Effect.addFinalizer(() => Effect.sync(() => history[Symbol.dispose]()));
    history.register();
    const messages = new AIChatMessagesResource(localization, events, registry, history, userResource, effects, sessionEvents);
    yield* Effect.addFinalizer(() => Effect.sync(() => messages[Symbol.dispose]()));
    messages.register();
    const conversations = new AIChatConversationsService(context, history, messages, chat, notifications);
    yield* Effect.addFinalizer(() => Effect.sync(() => conversations[Symbol.dispose]()));
    const message = new AIChatMessageService(messages, history, dialogs, localization, operations.manager);
    const input = new AIChatInputService(conversations, message, userResource, history);
    yield* Effect.addFinalizer(() => Effect.sync(() => input.dispose()));
    const attachments = new AIChatAttachmentsService(notifications, input, message);
    const paste = new AIChatAttachmentsPasteService(input, attachments);
    yield* Effect.addFinalizer(() => Effect.sync(() => paste.dispose()));
    const images = new AIChatAttachmentsImageHandlerService(attachments, localization);
    const tab = new AIChatTabService(ui.sideBar, chat, catalog);
    const functions = new AIChatFunctionsService(operations.nodes.manager, registry, context, navigator, conversations, localization, history);
    const actions = new AIChatMessageActionsService(
      workspace.editor,
      tabs,
      navigator,
      context,
      history,
      notifications,
      workspace.sources,
      localization,
      dialogs,
      workspace.permissions,
    );

    const bootstrap = new AIChatServiceBootstrap(
      ui.view.menus,
      ui.view.actions,
      chat,
      userResource,
      workspace.sources,
      tabs,
      tab,
      functions,
      attachments,
      paste,
      images,
    );

    yield* Effect.acquireRelease(
      Effect.sync(() =>
        application.registry.subscribe(application.session, () => {
          input.resetSession();
          context.setContext(null);
        }),
      ),
      release => Effect.sync(release),
    );

    return {
      registration: ui.registration,
      notifications,
      preferences,
      context,
      chat,
      catalog,
      registry,
      events,
      history,
      messages,
      conversations,
      message,
      input,
      attachments,
      paste,
      images,
      tab,
      functions,
      actions,
      bootstrap,
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireAIChat(services: ApplicationServices): Chat['Service'] {
  const ui = productUI(services);
  const schemas = acquireConnectionSchemas(services);

  if (!ui || !schemas) {
    throw new Error('Missing chat inputs');
  }

  const editor = acquireEditorNavigation(services);
  const inputs = Context.make(ChatInputs, { ui, schemas, editor }).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductProjects, Context.getUnsafe(services, ProductProjects)),
  );

  return Context.get(ui.registration.acquire(Chat.layer, inputs), Chat);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-chat',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    if (registerBootstrapSlot && services && productUI(services)) {
      const owned = acquireAIChat(services);
      serviceCollection
        .addTransient(AIChatContextService, value(owned.context))
        .addTransient(AIChatTabService, value(owned.tab))
        .addTransient(AIChatSettingsService, value(owned.preferences))
        .addTransient(AIChatService, value(owned.chat))
        .addTransient(AIChatMessageActionsService, value(owned.actions))
        .addTransient(AIChatMessageEventHandler, value(owned.events))
        .addTransient(AIChatMessagesResource, value(owned.messages))
        .addTransient(AIChatMessageService, value(owned.message))
        .addTransient(AIChatConversationsService, value(owned.conversations))
        .addTransient(AIChatConversationsResource, value(owned.history))
        .addTransient(AIChatFunctionsService, value(owned.functions))
        .addTransient(AIChatFunctionRegistryService, value(owned.registry))
        .addTransient(AIChatAttachmentsService, value(owned.attachments))
        .addTransient(AIChatAttachmentsPasteService, value(owned.paste))
        .addTransient(AIChatInputService, value(owned.input))
        .addTransient(AIChatAttachmentsImageHandlerService, value(owned.images))
        .addTransient(AIFunctionCatalog, value(owned.catalog))
        .addTransient(AIChatServiceBootstrap, value(owned.bootstrap));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(() => owned.context);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, AIChatServiceBootstrap)
        .addSingleton(Bootstrap, proxy(AIChatContextService));
    }

    serviceCollection
      .addSingleton(AIChatContextService)
      .addSingleton(AIChatTabService)
      .addSingleton(AIChatSettingsService, provider => {
        const service = new AIChatSettingsService(provider.getService(SettingsProviderService));

        service.register();

        return service;
      })
      .addSingleton(AIChatService)
      .addSingleton(AIChatMessageActionsService)
      .addSingleton(AIChatMessageEventHandler)
      .addSingleton(AIChatMessagesResource, provider => {
        const service = new AIChatMessagesResource(
          provider.getService(LocalizationService),
          provider.getService(AIChatMessageEventHandler),
          provider.getService(AIChatFunctionRegistryService),
          provider.getService(AIChatConversationsResource),
          provider.getService(UserInfoResource),
          provider.getService(EffectCompatibilityBootstrap),
          provider.getService(SessionEventSource),
        );

        try {
          service.register();
        } catch (error) {
          service[Symbol.dispose]();
          throw error;
        }

        return service;
      })
      .addSingleton(AIChatMessageService)
      .addSingleton(AIChatConversationsService)
      .addSingleton(AIChatConversationsResource, provider => {
        const service = new AIChatConversationsResource(provider.getService(EffectCompatibilityBootstrap), provider.getService(UserInfoResource));

        try {
          service.register();
        } catch (error) {
          service[Symbol.dispose]();
          throw error;
        }

        return service;
      })
      .addSingleton(AIChatFunctionsService)
      .addSingleton(AIChatFunctionRegistryService)
      .addSingleton(AIChatAttachmentsService)
      .addSingleton(AIChatAttachmentsPasteService)
      .addSingleton(AIChatInputService)
      .addSingleton(AIChatAttachmentsImageHandlerService)
      .addSingleton(AIFunctionCatalog);
  },
});
