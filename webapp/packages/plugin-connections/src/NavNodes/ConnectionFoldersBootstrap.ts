/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import {
  CONNECTION_FOLDER_NAME_VALIDATION,
  ConnectionFolderOperations,
  ConnectionInfoResource,
  createConnectionFolderParam,
  createConnectionParam,
  EConnectionFeature,
  getConnectionFolderId,
  getConnectionFolderIdFromNodeId,
  type IConnectionFolderParam,
  type IConnectionInfoParams,
  isConnectionNode,
} from '@cloudbeaver/core-connections';
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { LocalizationService } from '@cloudbeaver/core-localization';
import {
  DATA_CONTEXT_NAV_NODE,
  ENodeFeature,
  ENodeMoveType,
  getNodesFromContext,
  type INodeMoveData,
  isConnectionFolder,
  isProjectNode,
  type NavNode,
  NavNodeManagerService,
  navNodeMoveContext,
  NavTreeResource,
  ProjectsNavNodeService,
  ROOT_NODE_PATH,
} from '@cloudbeaver/core-navigation-tree';
import { getProjectNodeId, ProjectInfoResource, ProjectsService } from '@cloudbeaver/core-projects';
import { resourceKeyList } from '@cloudbeaver/core-resource';
import { createPath } from '@cloudbeaver/core-utils';
import { ACTION_DELETE, ACTION_NEW_FOLDER, ActionService, type IAction, MenuService } from '@cloudbeaver/core-view';
import {
  DATA_CONTEXT_ELEMENTS_TREE,
  MENU_ELEMENTS_TREE_TOOLS,
  MENU_NAVIGATION_TREE_CREATE,
  MENU_NAVIGATION_TREE_MANAGE,
  NavigationTreeService,
  NodeDeletionService,
  nodeDeletionPlanContext,
  TreeSelectionService,
} from '@cloudbeaver/plugin-navigation-tree';
import { FolderDialog } from '@cloudbeaver/plugin-projects';

import { ACTION_TREE_CREATE_FOLDER } from '../Actions/ACTION_TREE_CREATE_FOLDER.js';

@injectable(() => [
  LocalizationService,
  UserInfoResource,
  NavTreeResource,
  ActionService,
  MenuService,
  ConnectionInfoResource,
  NavNodeManagerService,
  ConnectionFolderOperations,
  CommonDialogService,
  NotificationService,
  ProjectInfoResource,
  ProjectsNavNodeService,
  NavigationTreeService,
  TreeSelectionService,
  NodeDeletionService,
  ProjectsService,
])
export class ConnectionFoldersBootstrap extends Bootstrap {
  constructor(
    private readonly localizationService: LocalizationService,
    private readonly userInfoResource: UserInfoResource,
    private readonly navTreeResource: NavTreeResource,
    private readonly actionService: ActionService,
    private readonly menuService: MenuService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly connectionFolderOperations: ConnectionFolderOperations,
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly projectsNavNodeService: ProjectsNavNodeService,
    private readonly navigationTreeService: NavigationTreeService,
    private readonly treeSelectionService: TreeSelectionService,
    private readonly nodeDeletionService: NodeDeletionService,
    private readonly projectsService: ProjectsService,
  ) {
    super();
  }

  override register(): void {
    this.navNodeManagerService.onMove.addHandler(this.moveConnectionToFolder.bind(this));

    this.actionService.addHandler({
      id: 'connection-folder-delete',
      menus: [MENU_NAVIGATION_TREE_MANAGE],
      actions: [ACTION_DELETE],
      contexts: [DATA_CONTEXT_NAV_NODE],
      isActionApplicable: context => this.isFolder(context.get(DATA_CONTEXT_NAV_NODE)!),
      isHidden: context => !this.canDelete(context.get(DATA_CONTEXT_NAV_NODE)!),
      isDisabled: context => this.nodeDeletionService.isDeleting || !this.canDelete(context.get(DATA_CONTEXT_NAV_NODE)!),
      handler: context => this.nodeDeletionService.deleteSelection(context),
    });

    this.nodeDeletionService.prepareDeletion.addHandler(async (nodes, contexts) => {
      const plan = contexts.getContext(nodeDeletionPlanContext);

      for (const node of nodes.filter(node => this.isFolder(node))) {
        const key = node.projectId ? this.connectionInfoResource.getConnectionIdForNodeId(node.projectId, node.uri) : undefined;
        const target = {
          node,
          type: 'ui_folder',
          warning: 'plugin_connections_delete_folder_warning',
          keepChildren: true,
        };

        const connection = key ? await this.connectionInfoResource.load(key).catch(() => undefined) : undefined;

        if ((key && !connection) || !this.canDelete(node)) {
          plan.exclude({ ...target, owner: 'connection-folders', reason: 'plugin_navigation_tree_delete_unavailable' });
          continue;
        }

        plan.addOperation({
          id: `delete-connection-folder:${node.uri}`,
          owner: 'connection-folders',
          targets: [target],
          execute: async () => {
            await this.navTreeResource.deleteNode(node.uri);
            return [{ targetId: node.uri, status: 'deleted' }];
          },
        });
      }
    });

    this.actionService.addHandler({
      id: 'tree-tools-menu-folders-handler',
      contexts: [DATA_CONTEXT_ELEMENTS_TREE],
      isActionApplicable: (context, action) => {
        const tree = context.get(DATA_CONTEXT_ELEMENTS_TREE)!;

        if (action !== ACTION_NEW_FOLDER || !this.userInfoResource.isAuthenticated() || tree.baseRoot !== ROOT_NODE_PATH) {
          return false;
        }

        const targetNode = this.treeSelectionService.getFirstSelectedNode(
          tree,
          getProjectNodeId,
          project => project.canEditDataSources,
          isProjectNode,
          isConnectionFolder,
        );

        return targetNode !== undefined;
      },
      getLoader: () => this.projectInfoResource.directoryLoader(),
      handler: this.elementsTreeActionHandler.bind(this),
    });

    this.menuService.addCreator({
      menus: [MENU_ELEMENTS_TREE_TOOLS],
      getItems: (context, items) => {
        if (!items.includes(ACTION_NEW_FOLDER)) {
          return [...items, ACTION_NEW_FOLDER];
        }

        return items;
      },
    });

    this.menuService.addCreator({
      menus: [MENU_NAVIGATION_TREE_CREATE],
      contexts: [DATA_CONTEXT_NAV_NODE, DATA_CONTEXT_ELEMENTS_TREE],
      isApplicable: context => {
        const node = context.get(DATA_CONTEXT_NAV_NODE)!;
        const tree = context.get(DATA_CONTEXT_ELEMENTS_TREE)!;
        const targetNode = this.treeSelectionService.getFirstSelectedNode(
          tree,
          getProjectNodeId,
          project => project.canEditDataSources,
          isProjectNode,
          isConnectionFolder,
        );

        if (
          ![isConnectionNode, isConnectionFolder, isProjectNode].some(check => check(node)) ||
          !this.userInfoResource.isAuthenticated() ||
          tree.baseRoot !== ROOT_NODE_PATH ||
          targetNode === undefined
        ) {
          return false;
        }

        return true;
      },
      getItems: (context, items) => [...items, ACTION_TREE_CREATE_FOLDER],
    });

    this.actionService.addHandler({
      id: 'nav-tree-create-create-folders-handler',
      // menus: [MENU_NAVIGATION_TREE_CREATE],
      contexts: [DATA_CONTEXT_NAV_NODE, DATA_CONTEXT_ELEMENTS_TREE],
      actions: [ACTION_TREE_CREATE_FOLDER],
      getLoader: () => this.projectInfoResource.directoryLoader(),
      handler: this.elementsTreeActionHandler.bind(this),
    });
  }

  private isFolder(node: NavNode): boolean {
    return isConnectionFolder(node) && !isConnectionNode(node);
  }

  private canDelete(node: NavNode): boolean {
    const connection = this.connectionInfoResource.getConnectionForNode(node.uri);

    return !!node.features?.includes(ENodeFeature.canDelete) && !connection?.features.includes(EConnectionFeature.restrictMetadataEdit);
  }

  private async moveConnectionToFolder({ type, targetNode, moveContexts }: INodeMoveData, contexts: IExecutionContextProvider<INodeMoveData>) {
    if (![isProjectNode, isConnectionFolder].some(check => check(targetNode))) {
      return;
    }

    const inventory = this.projectsService.captureInventory();

    const projects = await inventory.run();

    if (!projects || !inventory.isCurrent()) {
      return;
    }

    const move = contexts.getContext(navNodeMoveContext);
    const nodes = getNodesFromContext(moveContexts);
    const nodeIdList = nodes.map(node => node.uri);
    const children = this.navTreeResource.get(targetNode.uri) ?? [];
    const targetProject = this.projectsNavNodeService.getProject(targetNode.uri);

    if (!targetProject || !projects.some(project => project.id === targetProject.id && project.canEditDataSources)) {
      return;
    }

    const supported = nodes.every(node => {
      if (
        ![isConnectionNode, isConnectionFolder, isProjectNode].some(check => check(node)) ||
        targetProject !== this.projectsNavNodeService.getProject(node.uri) ||
        children.includes(node.uri) ||
        targetNode.uri === node.uri
      ) {
        return false;
      }

      return true;
    });

    if (!supported) {
      return;
    }

    if (type === ENodeMoveType.CanDrop) {
      move.setCanMove(true);
    } else {
      const childrenNode = children.map(this.navTreeResource.getNode);
      const folderDuplicates = nodes.filter(
        node =>
          isConnectionFolder(node) &&
          (childrenNode.some(child => child && isConnectionFolder(child) && child.name === node.name) ||
            nodes.some(child => isConnectionFolder(child) && child.name === node.name && child.uri !== node.uri)),
      );

      if (folderDuplicates.length > 0) {
        this.notificationService.logError({
          title: 'plugin_connections_connection_folder_move_failed',
          message: this.localizationService.translate('plugin_connections_connection_folder_move_duplication', undefined, {
            name: folderDuplicates.map(node => `"${node.name}"`).join(', '),
          }),
        });

        return;
      }

      try {
        await this.navTreeResource.moveTo(resourceKeyList(nodeIdList), targetNode.uri);

        if (!inventory.isCurrent()) {
          return;
        }

        const connections = nodeIdList
          .map(nodeId => {
            const connection = this.connectionInfoResource.getConnectionForNode(nodeId);

            if (connection) {
              return createConnectionParam(connection);
            }

            return null;
          })
          .filter<IConnectionInfoParams>(Boolean as any);

        this.connectionInfoResource.markOutdated(resourceKeyList(connections));
      } catch (exception: any) {
        if (inventory.isCurrent()) {
          this.notificationService.logException(exception, 'plugin_connections_connection_folder_move_failed');
        }
      }
    }
  }

  private async elementsTreeActionHandler(contexts: IDataContextProvider, action: IAction) {
    const tree = contexts.get(DATA_CONTEXT_ELEMENTS_TREE);

    if (tree === undefined) {
      return;
    }

    switch (action) {
      case ACTION_TREE_CREATE_FOLDER:
      case ACTION_NEW_FOLDER: {
        const targetNode = this.treeSelectionService.getFirstSelectedNode(
          tree,
          getProjectNodeId,
          project => project.canEditDataSources,
          isProjectNode,
          isConnectionFolder,
        );

        if (!targetNode) {
          this.notificationService.logError({ title: "Can't create folder", message: 'core_projects_no_default_project' });
          return;
        }

        let parentFolderParam: IConnectionFolderParam | undefined;

        if (targetNode.folderId) {
          const node = this.navTreeResource.getNode(targetNode.folderId);
          parentFolderParam = node ? getConnectionFolderIdFromNodeId(node) : undefined;
        }

        const isCurrent = this.navTreeResource.captureBranchSession();
        const isAdmitted = (projectId: string) => isCurrent() && !!this.projectInfoResource.get(projectId)?.canEditDataSources;
        const { status, result } = await this.commonDialogService.open(FolderDialog, {
          value: this.localizationService.translate('ui_folder_new_default_name'),
          projectId: targetNode.projectId,
          folder: parentFolderParam?.folderId,
          title: 'core_view_action_new_folder',
          icon: '/icons/folder.svg',
          create: true,
          selectProject: targetNode.selectProject,
          validation: async ({ name, folder, projectId }, setMessage) => {
            const trimmed = name.trim();

            if (trimmed.length === 0 || !trimmed.match(CONNECTION_FOLDER_NAME_VALIDATION)) {
              setMessage('connections_connection_folder_validation');
              return false;
            }

            try {
              const admitted = () => isAdmitted(projectId);
              const exists = await this.connectionFolderOperations.exists(projectId, createPath(folder, trimmed), admitted);

              return admitted() && !exists;
            } catch (exception: any) {
              setMessage('connections_connection_folder_validation');
              return false;
            }
          },
        });

        if (status == DialogueStateResult.Resolved && result && isCurrent()) {
          try {
            const admitted = () => isAdmitted(result.projectId);
            const folder = await this.connectionFolderOperations.create(result.projectId, result.name, result.folder, admitted);

            if (!admitted()) {
              return;
            }

            this.navTreeResource.markOutdated(
              result.folder
                ? getConnectionFolderId(createConnectionFolderParam(result.projectId, result.folder))
                : getProjectNodeId(result.projectId),
            );

            const newFolderId = getConnectionFolderId(createConnectionFolderParam(result.projectId, folder));
            await this.navigationTreeService.showNode(newFolderId);
          } catch (exception: any) {
            this.notificationService.logException(exception, "Can't create folder");
          }
        }

        break;
      }
    }
  }
}
