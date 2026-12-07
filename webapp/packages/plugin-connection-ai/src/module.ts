/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, ModuleRegistry, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';

import { ConnectionInfoAiResource } from './ConnectionInfoAiResource.js';
import { ConnectionAiSettingsService } from './connection-ai-settings/ConnectionAiSettingsService.js';
import { ConnectionFormAiService } from './connection-ai-settings/ConnectionFormAiService.js';
import { ConnectionAiScopeService } from './connection-custom-scope/connection-ai-settings/ConnectionAiScopeService.js';
import { AIChatScopeService } from './connection-custom-scope/ai-chat/AIChatScopeService.js';
import { ConversationScope } from './connection-custom-scope/ai-chat/ConversationScope.js';
import { LocaleService } from './LocaleService.js';
import { PluginBootstrap } from './PluginBootstrap.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-ai',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    serviceCollection
      .addSingleton(ConnectionInfoAiResource)
      .addSingleton(ConnectionFormAiService)
      .addSingleton(AIChatScopeService)
      .addSingleton(ConversationScope)
      .addSingleton(ConnectionAiSettingsService)
      .addSingleton(ConnectionAiScopeService);

    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(PluginBootstrap).addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(PluginBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
    } else {
      serviceCollection.addSingleton(Bootstrap, PluginBootstrap).addSingleton(Bootstrap, LocaleService);
    }
  },
});
