/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { type ConnectionsManagerService, getFolderPath } from '@cloudbeaver/core-connections';
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { Bootstrap } from '@cloudbeaver/core-di';
import type { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { DATA_CONTEXT_NAV_NODE, isConnectionFolder, isProjectNode, type NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { getProjectNodeId, type ProjectInfoResource } from '@cloudbeaver/core-projects';
import { type ActionService, DATA_CONTEXT_MENU, type IAction, type MenuService } from '@cloudbeaver/core-view';
import { ACTION_TREE_CREATE_CONNECTION, MENU_CONNECTIONS, MENU_TREE_CREATE_CONNECTION } from '@cloudbeaver/plugin-connections';
import {
  DATA_CONTEXT_ELEMENTS_TREE,
  MENU_ELEMENTS_TREE_TOOLS,
  MENU_NAVIGATION_TREE_CREATE,
  type TreeSelectionService,
} from '@cloudbeaver/plugin-navigation-tree';
import type { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';

import { ACTION_CONNECTION_CUSTOM } from './Actions/ACTION_CONNECTION_CUSTOM.js';
import type { CustomConnectionSettingsService } from './CustomConnectionSettingsService.js';
import type { IDriverSelectorDialogDependencies } from './DriverSelector/useDriverSelectorDialog.js';

const DriverSelectorDialog = importLazyComponent(() => import('./DriverSelector/DriverSelectorDialog.js').then(m => m.DriverSelectorDialog));
const WelcomeNewConnection = importLazyComponent(() => import('./WelcomeNewConnection.js').then(m => m.WelcomeNewConnection));

export class CustomConnectionPluginBootstrap extends Bootstrap {
  constructor(
    private readonly commonDialogService: CommonDialogService,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly customConnectionSettingsService: CustomConnectionSettingsService,
    private readonly treeSelectionService: TreeSelectionService,
    private readonly navigationTabsService: NavigationTabsService,
    private readonly navTreeResource: NavTreeResource,
    private readonly resolveDriverSelectorServices: () => Omit<IDriverSelectorDialogDependencies, 'connectionsManagerService'>,
  ) {
    super();
  }

  override register(): void | Promise<void> {
    const onOpen = () => this.openConnectionsDialog();

    this.navigationTabsService.welcomeContainer.add(
      () => createElement(WelcomeNewConnection, { onOpen }),
      undefined,
      () => this.isConnectionFeatureDisabled(true),
    );

    this.menuService.addCreator({
      menus: [MENU_CONNECTIONS],
      getItems: (context, items) => [ACTION_CONNECTION_CUSTOM, ...items],
    });

    this.menuService.addCreator({
      menus: [MENU_TREE_CREATE_CONNECTION],
      getItems: (context, items) => [ACTION_TREE_CREATE_CONNECTION, ...items],
      isApplicable: () => !this.isConnectionFeatureDisabled(true),
    });

    this.menuService.addCreator({
      menus: [MENU_NAVIGATION_TREE_CREATE],
      contexts: [DATA_CONTEXT_NAV_NODE, DATA_CONTEXT_ELEMENTS_TREE],
      isApplicable: context => {
        const node = context.get(DATA_CONTEXT_NAV_NODE);
        const tree = context.get(DATA_CONTEXT_ELEMENTS_TREE)!;
        const targetNode = this.treeSelectionService.getFirstSelectedNode(
          tree,
          getProjectNodeId,
          project => project.canEditDataSources,
          isProjectNode,
          isConnectionFolder,
        );

        if (![isConnectionFolder, isProjectNode].some(check => check(node)) || this.isConnectionFeatureDisabled(true) || targetNode === undefined) {
          return false;
        }

        return true;
      },
      getItems: (context, items) => [ACTION_TREE_CREATE_CONNECTION, ...items],
    });

    this.actionService.addHandler({
      id: 'nav-tree-create-create-connection-handler',
      actions: [ACTION_TREE_CREATE_CONNECTION],
      getActionInfo: (context, action) => {
        const menu = context.get(DATA_CONTEXT_MENU);

        if (menu === MENU_ELEMENTS_TREE_TOOLS) {
          return { ...action.info, icon: '/icons/plugin_connection_new_sm.svg' };
        }

        return action.info;
      },
      getLoader: () => this.projectInfoResource.directoryLoader(),
      handler: this.createConnectionHandler.bind(this),
    });

    this.actionService.addHandler({
      id: 'connection-custom',
      actions: [ACTION_CONNECTION_CUSTOM],
      isHidden: (context, action) => this.isConnectionFeatureDisabled(action === ACTION_CONNECTION_CUSTOM),
      getLoader: () => this.projectInfoResource.directoryLoader(),
      handler: this.createConnectionHandler.bind(this),
    });
  }

  private async createConnectionHandler(context: IDataContextProvider, action: IAction) {
    switch (action) {
      case ACTION_TREE_CREATE_CONNECTION: {
        const tree = context.get(DATA_CONTEXT_ELEMENTS_TREE)!;
        const projectId = this.treeSelectionService.getSelectedProject(tree, isProjectNode)?.id;
        const selectedNode = this.treeSelectionService.getFirstSelectedNode(
          tree,
          getProjectNodeId,
          project => project.canEditDataSources,
          isProjectNode,
          isConnectionFolder,
        );

        const node = selectedNode?.folderId ? this.navTreeResource.getNode(selectedNode.folderId) : undefined;
        const folderPath = node ? getFolderPath(node) : undefined;
        await this.openConnectionsDialog(projectId, folderPath);
        break;
      }
      case ACTION_CONNECTION_CUSTOM:
        await this.openConnectionsDialog();
        break;
    }
  }

  private isConnectionFeatureDisabled(hasSettings: boolean) {
    if (this.connectionsManagerService.createConnectionProjects.length === 0) {
      return true;
    }

    if (hasSettings) {
      return this.customConnectionSettingsService.disabled;
    }

    return false;
  }

  async openConnectionsDialog(projectId?: string, folderPath?: string): Promise<void> {
    await this.commonDialogService.open(DriverSelectorDialog, {
      projectId,
      folderPath,
      dependencies: { ...this.resolveDriverSelectorServices(), connectionsManagerService: this.connectionsManagerService },
    });
  }
}
