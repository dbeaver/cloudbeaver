/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { productUI } from '@cloudbeaver/core-ui/module';
import { ProductConnections } from '@cloudbeaver/core-connections/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { AIChatConversationsResource } from '@cloudbeaver/plugin-ai-chat';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { acquireAIChat } from '@cloudbeaver/plugin-ai-chat/module';
import { acquireConnectionForms } from '@cloudbeaver/plugin-connections/module';

import {
  Bootstrap,
  factory,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';

import { ConnectionInfoAiResource } from './ConnectionInfoAiResource.js';
import { ConnectionAiSettingsService } from './connection-ai-settings/ConnectionAiSettingsService.js';
import { ConnectionFormAiService } from './connection-ai-settings/ConnectionFormAiService.js';
import { ConnectionAiScopeService } from './connection-custom-scope/connection-ai-settings/ConnectionAiScopeService.js';
import { AIChatScopeService } from './connection-custom-scope/ai-chat/AIChatScopeService.js';
import { ConversationScope } from './connection-custom-scope/ai-chat/ConversationScope.js';
import { registerLocale } from './LocaleService.js';
import { PluginBootstrap } from './PluginBootstrap.js';

class ConnectionAIInputs extends Context.Service<
  ConnectionAIInputs,
  {
    readonly ui: NonNullable<ReturnType<typeof productUI>>;
    readonly forms: NonNullable<ReturnType<typeof acquireConnectionForms>>;
    readonly chat: ReturnType<typeof acquireAIChat>;
  }
>()('cloudbeaver/ConnectionAIInputs') {}

class ConnectionAI extends Context.Service<ConnectionAI>()('cloudbeaver/ConnectionAI', {
  make: Effect.gen(function* acquireConnectionAI() {
    const { ui, forms, chat } = yield* ConnectionAIInputs;
    const { connectionResource } = yield* ProductConnections;
    const { effects, config, expiry } = yield* ProductSession;
    const info = yield* Effect.acquireRelease(
      Effect.sync(() => new ConnectionInfoAiResource(effects, config, expiry)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    const form = new ConnectionFormAiService(ui.localization, ui.notifications);
    const chatScope = new AIChatScopeService(chat.conversations, connectionResource);
    const conversationScope = new ConversationScope(effects, chat.history);
    yield* Effect.acquireRelease(
      Effect.sync(() => conversationScope.register()),
      release => Effect.sync(release),
    );

    const settings = new ConnectionAiSettingsService(forms.form, config, info, chat.message, chat.history, ui.dialogs, ui.localization);

    const scope = new ConnectionAiScopeService(form, info);

    return { info, form, chatScope, conversationScope, settings, scope, bootstrap: new PluginBootstrap(settings, chatScope, scope) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireConnectionAI(services?: ApplicationServices): ConnectionAI['Service'] | undefined {
  const ui = productUI(services);
  const forms = acquireConnectionForms(services);

  if (!services || !ui || !forms) {
    return undefined;
  }

  const chat = acquireAIChat(services);
  const inputs = Context.make(ConnectionAIInputs, { ui, forms, chat }).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
  );

  return Context.get(ui.registration.acquire(ConnectionAI.layer, inputs), ConnectionAI);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-ai',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owned = acquireConnectionAI(services);

    if (registerBootstrapSlot && owned) {
      serviceCollection
        .addTransient(ConnectionInfoAiResource, value(owned.info))
        .addTransient(ConnectionFormAiService, value(owned.form))
        .addTransient(AIChatScopeService, value(owned.chatScope))
        .addTransient(ConversationScope, value(owned.conversationScope))
        .addTransient(ConnectionAiSettingsService, value(owned.settings))
        .addTransient(ConnectionAiScopeService, value(owned.scope))
        .addTransient(PluginBootstrap, value(owned.bootstrap));

      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection
        .addSingleton(ConnectionInfoAiResource)
        .addSingleton(ConnectionFormAiService)
        .addSingleton(AIChatScopeService)
        .addSingleton(
          ConversationScope,
          factory(
            (effects, history) => {
              const owner = new ConversationScope(effects, history);
              owner.register();

              return owner;
            },
            EffectCompatibilityBootstrap,
            AIChatConversationsResource,
          ),
        )
        .addSingleton(ConnectionAiSettingsService)
        .addSingleton(ConnectionAiScopeService);

      serviceCollection.addSingleton(Bootstrap, PluginBootstrap).addSingleton(Bootstrap, registerLocale);
    }
  },
});
