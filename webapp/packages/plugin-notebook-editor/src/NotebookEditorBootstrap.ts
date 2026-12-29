/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ActionService, MenuService } from '@cloudbeaver/core-view';
import { AIChatConversationsService } from '@cloudbeaver/plugin-ai-chat';
import { DATA_CONTEXT_ELEMENTS_TREE, MENU_ELEMENTS_TREE_TOOLS, MENU_NAVIGATION_TREE_CREATE } from '@cloudbeaver/plugin-navigation-tree';
import { ResourceManagerPanelService } from '@cloudbeaver/plugin-navigation-tree-rm';
import { MENU_TOOLS } from '@cloudbeaver/plugin-tools-panel';
import { RESOURCES_NODE_PATH } from '@cloudbeaver/core-resource-manager';

import { ACTION_NEW_NOTEBOOK } from './Actions/ACTION_NEW_NOTEBOOK.js';
import { NOTEBOOK_TYPE_ID, NotebookEditorService } from './NotebookEditorService.js';
import { NotebookTabService } from './NotebookTabService.js';

const ConversationNotebookMenuItem = importLazyComponent(() => import('./ConversationNotebookMenuItem.js').then(m => m.ConversationNotebookMenuItem));

@injectable(() => [ResourceManagerPanelService, NotebookEditorService, NotebookTabService, AIChatConversationsService, ActionService, MenuService])
export class NotebookEditorBootstrap extends Bootstrap {
  constructor(
    private readonly resourceManagerPanelService: ResourceManagerPanelService,
    private readonly notebookEditorService: NotebookEditorService,
    private readonly notebookTabService: NotebookTabService,
    private readonly aiChatConversationsService: AIChatConversationsService,
    private readonly actionService: ActionService,
    private readonly menuService: MenuService,
  ) {
    super();
  }

  override register(): void {
    this.resourceManagerPanelService.registerResourceType({
      id: NOTEBOOK_TYPE_ID,
      isEnabled: () => this.notebookEditorService.enabled,
    });

    this.notebookTabService.registerTabHandler();

    this.aiChatConversationsService.menuSections.add(ConversationNotebookMenuItem, 2, ({ conversation }) => !conversation.canUseNotebook);

    this.menuService.addCreator({
      menus: [MENU_TOOLS],
      getItems: (context, items) => [...items, ACTION_NEW_NOTEBOOK],
    });

    this.menuService.addCreator({
      menus: [MENU_ELEMENTS_TREE_TOOLS, MENU_NAVIGATION_TREE_CREATE],
      contexts: [DATA_CONTEXT_ELEMENTS_TREE],
      getItems: (context, items) =>
        context.get(DATA_CONTEXT_ELEMENTS_TREE)?.baseRoot === RESOURCES_NODE_PATH ? [...items, ACTION_NEW_NOTEBOOK] : items,
    });

    this.actionService.addHandler({
      id: 'notebook-create',
      actions: [ACTION_NEW_NOTEBOOK],
      isHidden: () => !this.notebookEditorService.canCreate,
      handler: context => this.notebookTabService.create(context.get(DATA_CONTEXT_ELEMENTS_TREE)),
    });
  }
}
