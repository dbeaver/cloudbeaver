/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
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

export default Layer.module(
  LocaleService,
  AIChatServiceBootstrap,
  AIChatContextService,
  AIChatSettingsService,
  AIChatMessagesResource,
  AIChatConversationsResource,
  AIChatTabService,
  AIChatService,
  AIChatMessageActionsService,
  AIChatMessageEventHandler,
  AIChatMessageService,
  AIChatConversationsService,
  AIChatConversationMetricsResource,
  AIChatFunctionsService,
  AIChatFunctionRegistryService,
  AIChatAttachmentsService,
  AIChatAttachmentsPasteService,
  AIChatInputService,
  AIChatAttachmentsImageHandlerService,
  AIFunctionsResource,
);
