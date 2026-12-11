/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, inject } from '@cloudbeaver/core-di';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { ActionService, DATA_CONTEXT_MENU, MenuService } from '@cloudbeaver/core-view';
import { getCachedDataResourceLoaderState } from '@cloudbeaver/core-resource';
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { DATA_CONTEXT_SQL_EDITOR_STATE, ESqlDataSourceFeatures, SQL_EDITOR_ACTIONS_MENU, SqlDataSourceService } from '@cloudbeaver/plugin-sql-editor';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import { MENU_APP_ACTIONS } from '@cloudbeaver/plugin-top-app-bar';

import { AIChatService } from './AIChat/AIChatService.js';
import { ACTION_OPEN_AI_CHAT } from './actions/ACTION_OPEN_AI_CHAT.js';
import { AIChatTabService } from './AIChatTabService.js';
import { AIChatFunctionsService } from './AIChatFunctionsService.js';
import { AIChatAttachmentsService } from './AIChatAttachments/AIChatAttachmentsService.js';
import { AIChatAttachmentsPasteService } from './AIChatAttachments/AIChatAttachmentsPasteService.js';
import { AIChatAttachmentsImageHandlerService } from './AIChatAttachmentsHandlers/AIChatAttachmentsImageHandler/AIChatAttachmentsImageHandlerService.js';

const WelcomeAIChat = importLazyComponent(() => import('./WelcomeAIChat.js').then(m => m.WelcomeAIChat));

export class AIChatServiceBootstrap extends Bootstrap {
  private readonly menuService = inject(MenuService);
  private readonly actionService = inject(ActionService);
  private readonly aiChatService = inject(AIChatService);
  private readonly userInfoResource = inject(UserInfoResource);
  private readonly sqlDataSourceService = inject(SqlDataSourceService);
  private readonly navigationTabsService = inject(NavigationTabsService);
  private readonly aiChatTabService = inject(AIChatTabService);
  private readonly aiChatFunctionsService = inject(AIChatFunctionsService);
  private readonly aiChatAttachmentsService = inject(AIChatAttachmentsService);
  private readonly aiChatAttachmentsPasteService = inject(AIChatAttachmentsPasteService);
  private readonly aiChatAttachmentsImageHandlerService = inject(AIChatAttachmentsImageHandlerService);

  override register(): void {
    this.aiChatFunctionsService.register();
    this.aiChatAttachmentsService.register();
    this.aiChatAttachmentsImageHandlerService.register();
    this.aiChatAttachmentsPasteService.register();

    this.menuService.addCreator({
      menus: [MENU_APP_ACTIONS],
      getItems: (context, items) => [...items, ACTION_OPEN_AI_CHAT],
    });

    this.actionService.addHandler({
      id: 'ai-chat-base',
      actions: [ACTION_OPEN_AI_CHAT],
      isHidden: () => !this.aiChatService.isEnabled,
      getLoader: () => [getCachedDataResourceLoaderState(this.userInfoResource, () => undefined)],
      getActionInfo: (context, action) => {
        if (context.get(DATA_CONTEXT_MENU) === MENU_APP_ACTIONS) {
          return { ...action.info, label: '', icon: '/icons/ai_toggle.svg' };
        }

        return action.info;
      },
      handler: () => this.aiChatTabService.open(),
    });

    this.menuService.addCreator({
      menus: [SQL_EDITOR_ACTIONS_MENU],
      contexts: [DATA_CONTEXT_SQL_EDITOR_STATE],
      getItems: (context, items) => [...items, ACTION_OPEN_AI_CHAT],
      isApplicable: context => {
        const state = context.get(DATA_CONTEXT_SQL_EDITOR_STATE)!;
        const dataSource = this.sqlDataSourceService.get(state.editorId);

        return !!dataSource?.hasFeature(ESqlDataSourceFeatures.script);
      },
    });

    this.aiChatTabService.register();
    this.navigationTabsService.welcomeContainer.add(WelcomeAIChat, undefined, () => !this.aiChatService.isEnabled);
  }
}
