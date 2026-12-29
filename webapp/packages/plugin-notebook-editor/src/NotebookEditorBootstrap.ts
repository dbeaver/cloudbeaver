/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ACTION_SAVE, ActionService, KEY_BINDING_SAVE, KeyBindingService, MenuService } from '@cloudbeaver/core-view';
import { DATA_CONTEXT_ELEMENTS_TREE, MENU_ELEMENTS_TREE_TOOLS, MENU_NAVIGATION_TREE_CREATE } from '@cloudbeaver/plugin-navigation-tree';
import { DATA_CONTEXT_RESOURCE_MANAGER_TREE_RESOURCE_TYPE_ID, ResourceManagerPanelService } from '@cloudbeaver/plugin-navigation-tree-rm';

import { ACTION_NEW_NOTEBOOK } from './Actions/ACTION_NEW_NOTEBOOK.js';
import { DATA_CONTEXT_NOTEBOOK } from './DATA_CONTEXT_NOTEBOOK.js';
import { MENU_NOTEBOOK_FOOTER } from './MENU_NOTEBOOK_FOOTER.js';
import { NOTEBOOK_TYPE_ID, NotebookEditorService } from './NotebookEditorService.js';
import { NotebookTabService } from './NotebookTabService.js';

@injectable(() => [ResourceManagerPanelService, NotebookEditorService, NotebookTabService, ActionService, MenuService, KeyBindingService])
export class NotebookEditorBootstrap extends Bootstrap {
  constructor(
    private readonly resourceManagerPanelService: ResourceManagerPanelService,
    private readonly notebookEditorService: NotebookEditorService,
    private readonly notebookTabService: NotebookTabService,
    private readonly actionService: ActionService,
    private readonly menuService: MenuService,
    private readonly keyBindingService: KeyBindingService,
  ) {
    super();
  }

  override register(): void {
    this.resourceManagerPanelService.registerResourceType({
      id: NOTEBOOK_TYPE_ID,
      isEnabled: () => this.notebookEditorService.enabled,
    });

    this.notebookTabService.registerTabHandler();

    this.menuService.addCreator({
      menus: [MENU_NOTEBOOK_FOOTER],
      contexts: [DATA_CONTEXT_NOTEBOOK],
      getItems: (context, items) => [ACTION_SAVE, ...items],
    });

    const save = {
      id: 'notebook-save',
      contexts: [DATA_CONTEXT_NOTEBOOK],
      actions: [ACTION_SAVE],
      handler: async (context: IDataContextProvider) => {
        const notebook = context.get(DATA_CONTEXT_NOTEBOOK);

        if (notebook) {
          await this.notebookEditorService.save(notebook.resourceKey, notebook.document);
        }
      },
    };

    this.actionService.addHandler({
      ...save,
      isDisabled: context => {
        const document = context.get(DATA_CONTEXT_NOTEBOOK)?.document;

        return !document?.dirty || document.saving;
      },
    });

    this.keyBindingService.addKeyBindingHandler({ ...save, binding: KEY_BINDING_SAVE });

    const menus = [MENU_ELEMENTS_TREE_TOOLS, MENU_NAVIGATION_TREE_CREATE];
    const contexts = [DATA_CONTEXT_ELEMENTS_TREE, DATA_CONTEXT_RESOURCE_MANAGER_TREE_RESOURCE_TYPE_ID];

    this.menuService.addCreator({
      menus,
      contexts,
      isApplicable: context => {
        const type = context.get(DATA_CONTEXT_RESOURCE_MANAGER_TREE_RESOURCE_TYPE_ID);

        return type === undefined || type === NOTEBOOK_TYPE_ID;
      },
      getItems: (context, items) => [...items, ACTION_NEW_NOTEBOOK],
    });

    this.actionService.addHandler({
      id: 'notebook-create',
      menus,
      contexts,
      actions: [ACTION_NEW_NOTEBOOK],
      isHidden: () => !this.notebookEditorService.creatableType,
      getActionInfo: (context, action) => ({ ...action.info, icon: this.notebookEditorService.creatableType?.icon }),
      handler: context => this.notebookTabService.create(context.get(DATA_CONTEXT_ELEMENTS_TREE)),
    });
  }
}
