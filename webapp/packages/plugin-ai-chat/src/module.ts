/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { Bootstrap, ModuleRegistry, proxy, type RegisterAfterBootstrap, type RegisterBootstrapSlot } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionEventSource } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { SettingsProviderService } from '@cloudbeaver/core-settings';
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
import { AIChatFunctionsService } from './AIChatFunctionsService.js';
import { AIChatFunctionRegistryService } from './AIChatFunctionRegistryService.js';
import { AIFunctionCatalog } from './AIFunctionCatalog.js';
import { AIChatAttachmentsService } from './AIChatAttachments/AIChatAttachmentsService.js';
import { AIChatAttachmentsPasteService } from './AIChatAttachments/AIChatAttachmentsPasteService.js';
import { AIChatAttachmentsImageHandlerService } from './AIChatAttachmentsHandlers/AIChatAttachmentsImageHandler/AIChatAttachmentsImageHandlerService.js';
import { AIChatInputService } from './AIChat/AIChatInput/AIChatInputService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-chat',

  configure: (serviceCollection, _registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService).addSingleton(AIChatServiceBootstrap);
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(AIChatServiceBootstrap));
      registerBootstrapSlot(provider => provider.getService(AIChatContextService));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, LocaleService)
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
