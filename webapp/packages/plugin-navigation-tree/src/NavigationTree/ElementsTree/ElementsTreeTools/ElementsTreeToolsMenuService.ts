/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { injectable } from '@cloudbeaver/core-di';
import { ACTION_COLLAPSE_ALL, ACTION_FILTER, ActionService, type IAction, KeyBindingService, MenuService } from '@cloudbeaver/core-view';

import { DATA_CONTEXT_ELEMENTS_TREE } from '../DATA_CONTEXT_ELEMENTS_TREE.js';
import { KEY_BINDING_COLLAPSE_ALL } from '../KEY_BINDING_COLLAPSE_ALL.js';
import { MENU_ELEMENTS_TREE_TOOLS } from './MENU_ELEMENTS_TREE_TOOLS.js';
import { KEY_BINDING_ENABLE_FILTER } from './NavigationTreeSettings/KEY_BINDING_ENABLE_FILTER.js';

@injectable(() => [ActionService, KeyBindingService, MenuService])
export class ElementsTreeToolsMenuService {
  constructor(
    private readonly actionService: ActionService,
    private readonly keyBindingService: KeyBindingService,
    private readonly menuService: MenuService,
  ) {}

  register(): void {
    this.actionService.addHandler({
      id: 'tree-tools-menu-base-handler',
      isActionApplicable(context, action): boolean {
        const tree = context.get(DATA_CONTEXT_ELEMENTS_TREE);

        if (!tree) {
          return false;
        }

        if (action === ACTION_COLLAPSE_ALL) {
          return tree.getExpanded().length > 0;
        }

        return false;
      },
      handler: this.elementsTreeActionHandler.bind(this),
    });

    this.menuService.addCreator({
      menus: [MENU_ELEMENTS_TREE_TOOLS],
      getItems: (context, items) => [...items, ACTION_COLLAPSE_ALL],
    });

    this.registerBindings();
  }

  private registerBindings() {
    this.actionService.addHandler({
      id: 'nav-tree-filter',
      actions: [ACTION_FILTER],
      contexts: [DATA_CONTEXT_ELEMENTS_TREE],
      handler: this.switchFilter.bind(this),
    });

    this.actionService.addHandler({
      id: 'elements-tree-base',
      isActionApplicable: (contexts, action): boolean => {
        const tree = contexts.get(DATA_CONTEXT_ELEMENTS_TREE);

        if (!tree) {
          return false;
        }

        if (action === ACTION_COLLAPSE_ALL) {
          return tree.getExpanded().length > 0;
        }

        return false;
      },
      handler: this.elementsTreeActionHandler.bind(this),
    });

    this.keyBindingService.addKeyBindingHandler({
      id: 'nav-tree-filter',
      binding: KEY_BINDING_ENABLE_FILTER,
      actions: [ACTION_FILTER],
      contexts: [DATA_CONTEXT_ELEMENTS_TREE],
      handler: this.switchFilter.bind(this),
    });

    this.keyBindingService.addKeyBindingHandler({
      id: 'elements-tree-collapse',
      binding: KEY_BINDING_COLLAPSE_ALL,
      actions: [ACTION_COLLAPSE_ALL],
      contexts: [DATA_CONTEXT_ELEMENTS_TREE],
      handler: this.elementsTreeActionHandler.bind(this),
    });
  }

  private switchFilter(contexts: IDataContextProvider) {
    const settings = contexts.get(DATA_CONTEXT_ELEMENTS_TREE)?.settings;

    if (settings) {
      settings.filter = !settings.filter;
    }
  }

  private elementsTreeActionHandler(contexts: IDataContextProvider, action: IAction) {
    const tree = contexts.get(DATA_CONTEXT_ELEMENTS_TREE);

    if (tree === undefined) {
      return;
    }

    switch (action) {
      case ACTION_COLLAPSE_ALL:
        tree.collapse();
        break;
    }
  }
}
