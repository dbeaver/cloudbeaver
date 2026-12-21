/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { CONNECTION_FOLDER_NAME_VALIDATION } from '@cloudbeaver/core-connections';
import type { IDataContextProvider } from '@cloudbeaver/core-data-context';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { LocalizationService } from '@cloudbeaver/core-localization';
import {
  ENodeMoveType,
  getNodesFromContext,
  type INodeMoveData,
  NavNodeManagerService,
  navNodeMoveContext,
  NavTreeResource,
  ProjectsNavNodeService,
} from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { CachedTreeChildrenKey, resourceKeyList, type ResourceKeyList, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import {
  getRmResourceKey,
  getRmResourcePath,
  isRMProjectNode,
  isRMResourceNode,
  NAV_NODE_TYPE_RM_PROJECT,
  NAV_NODE_TYPE_RM_RESOURCE,
  ResourceManagerResource,
  RESOURCES_NODE_PATH,
} from '@cloudbeaver/core-resource-manager';
import { createPath, getPathParent } from '@cloudbeaver/core-utils';
import { ACTION_NEW_FOLDER, ActionService, type IAction, type IActionHandlerOptions, MenuService } from '@cloudbeaver/core-view';
import {
  DATA_CONTEXT_ELEMENTS_TREE,
  MENU_ELEMENTS_TREE_TOOLS,
  MENU_NAVIGATION_TREE_CREATE,
  TreeSelectionService,
} from '@cloudbeaver/plugin-navigation-tree';
import { FolderDialog } from '@cloudbeaver/plugin-projects';
import { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';

import { NavResourceNodeService } from '../NavResourceNodeService.js';
import { DATA_CONTEXT_RESOURCE_MANAGER_TREE_RESOURCE_TYPE_ID } from '../Tree/DATA_CONTEXT_RESOURCE_MANAGER_TREE_RESOURCE_TYPE_ID.js';
import { getResourceKeyFromNodeId } from './getResourceKeyFromNodeId.js';
import { getResourceNodeId } from './getResourceNodeId.js';
import { getRmProjectNodeId } from './getRmProjectNodeId.js';

@injectable(() => [
  LocalizationService,
  NavTreeResource,
  NotificationService,
  UserInfoResource,
  NavNodeManagerService,
  ResourceManagerResource,
  ResourceManagerService,
  ProjectInfoResource,
  CommonDialogService,
  ActionService,
  MenuService,
  NavResourceNodeService,
  TreeSelectionService,
  ProjectsNavNodeService,
])
export class ResourceFoldersBootstrap extends Bootstrap {
  private detachTree?: () => void;
  constructor(
    private readonly localizationService: LocalizationService,
    private readonly navTreeResource: NavTreeResource,
    private readonly notificationService: NotificationService,
    private readonly userInfoResource: UserInfoResource,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly resourceManagerResource: ResourceManagerResource,
    private readonly resourceManagerService: ResourceManagerService,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly commonDialogService: CommonDialogService,
    private readonly actionService: ActionService,
    private readonly menuService: MenuService,
    private readonly navResourceNodeService: NavResourceNodeService,
    private readonly treeSelectionService: TreeSelectionService,
    private readonly projectsNavNodeService: ProjectsNavNodeService,
  ) {
    super();
  }

  override register(addAction: (handler: IActionHandlerOptions) => void = handler => this.actionService.addHandler(handler)): void {
    this.detachTree ??= this.syncNavTree();

    addAction({
      id: 'tree-tools-menu-resource-folders-handler',
      actions: [ACTION_NEW_FOLDER],
      contexts: [DATA_CONTEXT_ELEMENTS_TREE, DATA_CONTEXT_RESOURCE_MANAGER_TREE_RESOURCE_TYPE_ID],
      isActionApplicable: context => {
        const tree = context.get(DATA_CONTEXT_ELEMENTS_TREE)!;

        if (!tree.baseRoot.startsWith(RESOURCES_NODE_PATH) || !this.userInfoResource.isAuthenticated()) {
          return false;
        }

        return true;
      },
      getLoader: () => this.projectInfoResource.directoryLoader(),
      isDisabled: context => {
        const tree = context.get(DATA_CONTEXT_ELEMENTS_TREE)!;

        return (
          this.treeSelectionService.getFirstSelectedNode(
            tree,
            getRmProjectNodeId,
            project => project.canEditResources,
            isRMProjectNode,
            node => isRMResourceNode(node) && Boolean(node?.folder),
          ) === undefined
        );
      },
      handler: this.elementsTreeActionHandler.bind(this),
    });

    this.menuService.addCreator({
      menus: [MENU_ELEMENTS_TREE_TOOLS, MENU_NAVIGATION_TREE_CREATE],
      contexts: [DATA_CONTEXT_ELEMENTS_TREE, DATA_CONTEXT_RESOURCE_MANAGER_TREE_RESOURCE_TYPE_ID],
      getItems: (context, items) => {
        if (!items.includes(ACTION_NEW_FOLDER)) {
          return [...items, ACTION_NEW_FOLDER];
        }

        return items;
      },
    });
  }

  private async moveResourceToFolder({ type, targetNode, moveContexts }: INodeMoveData, contexts: IExecutionContextProvider<INodeMoveData>) {
    const current = this.navTreeResource.captureBranchSession();
    const move = contexts.getContext(navNodeMoveContext);
    const nodes = getNodesFromContext(moveContexts);
    const nodeIdList = nodes.map(node => node.uri);
    const children = this.navTreeResource.get(targetNode.uri) ?? [];
    const targetProject = this.projectsNavNodeService.getProject(targetNode.uri);

    if (!current() || !targetProject?.canEditResources || (!targetNode.folder && targetNode.nodeType !== NAV_NODE_TYPE_RM_PROJECT)) {
      return;
    }

    const supported = nodes.every(node => {
      if (
        ![NAV_NODE_TYPE_RM_PROJECT, NAV_NODE_TYPE_RM_RESOURCE].includes(node.nodeType!) ||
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

    if (type === ENodeMoveType.CanDrop && targetNode.nodeType) {
      move.setCanMove(true);
    } else {
      try {
        const targetRmFolderId = getResourceKeyFromNodeId(targetNode.uri);

        if (targetRmFolderId) {
          for (const nodeId of nodeIdList) {
            if (!current() || !this.projectInfoResource.get(targetProject.id)?.canEditResources) {
              return;
            }

            const rmNodeId = getResourceKeyFromNodeId(nodeId);

            if (rmNodeId) {
              const key = getRmResourceKey(rmNodeId);

              if (key.name) {
                await this.navResourceNodeService.move(rmNodeId, createPath(targetRmFolderId, key.name));
              }
            }
          }
        }
      } catch (exception: any) {
        if (current()) {
          this.notificationService.logException(exception, 'plugin_resource_manager_folder_move_failed');
        }
      }
    }
  }

  private async elementsTreeActionHandler(contexts: IDataContextProvider, action: IAction) {
    const resourceTypeId = contexts.get(DATA_CONTEXT_RESOURCE_MANAGER_TREE_RESOURCE_TYPE_ID)!;
    const tree = contexts.get(DATA_CONTEXT_ELEMENTS_TREE)!;

    switch (action) {
      case ACTION_NEW_FOLDER: {
        const targetNode = this.treeSelectionService.getFirstSelectedNode(
          tree,
          getRmProjectNodeId,
          project => project.canEditResources,
          isRMProjectNode,
          node => isRMResourceNode(node) && Boolean(node?.folder),
        );

        if (!targetNode) {
          return;
        }

        let path: string | undefined;

        if (targetNode.folderId) {
          const resourceKey = getResourceKeyFromNodeId(targetNode.folderId);

          if (resourceKey !== undefined) {
            const key = getRmResourceKey(resourceKey);

            if (key.path) {
              path = key.path;
            }
          }
        }

        const current = this.navTreeResource.captureBranchSession();
        const admitted = (id: string) =>
          current() && this.userInfoResource.isAuthenticated() && this.projectInfoResource.get(id)?.canEditResources === true;

        const { status, result } = await this.commonDialogService.open(FolderDialog, {
          value: this.localizationService.translate('ui_folder_new'),
          projectId: targetNode.projectId,
          folder: path,
          title: 'core_view_action_new_folder',
          icon: '/icons/folder.svg',
          create: true,
          selectProject: targetNode.selectProject,
          filterProject: project => project.canEditResources,
          validation: async ({ name, folder, projectId }, setMessage) => {
            const trimmed = name.trim();

            if (!admitted(projectId) || trimmed.length === 0 || !trimmed.match(CONNECTION_FOLDER_NAME_VALIDATION)) {
              setMessage('connections_connection_folder_validation');
              return false;
            }

            const root = this.getResourceTypeFolder(projectId, resourceTypeId);
            const key = getRmResourcePath(projectId, folder ?? root);

            try {
              await this.resourceManagerResource.load(CachedTreeChildrenKey(key));

              return admitted(projectId) && !this.resourceManagerResource.has(createPath(key, trimmed));
            } catch {
              setMessage('connections_connection_folder_validation');
              return false;
            }
          },
        });

        if (status === DialogueStateResult.Resolved && result !== undefined && admitted(result.projectId)) {
          try {
            const root = this.getResourceTypeFolder(result.projectId, resourceTypeId);
            const key = getRmResourcePath(result.projectId, result.folder ?? root);
            await this.resourceManagerResource.create(createPath(key, result.name), true);

            if (admitted(result.projectId)) {
              this.navTreeResource.refreshNode(getRmProjectNodeId(result.projectId));
            }
          } catch (exception: any) {
            if (current()) {
              this.notificationService.logException(exception, 'Error occurred while renaming');
            }
          }
        }

        break;
      }
    }
  }

  private getResourceTypeFolder(projectId: string, resourceTypeId: string | undefined): string | undefined {
    if (!resourceTypeId) {
      return undefined;
    }

    const project = this.projectInfoResource.get(projectId);

    if (!project) {
      return undefined;
    }

    const resourceFolder = this.resourceManagerService.getRootFolder(project, resourceTypeId);

    return resourceFolder;
  }

  protected override dispose(): void {
    this.detachTree?.();
    this.detachTree = undefined;
  }

  private syncNavTree() {
    const move = this.moveResourceToFolder.bind(this);
    const update = (key: string | ResourceKeyList<string>) => {
      const updated = resourceKeyList(
        [...new Set(ResourceKeyUtils.mapArray(key, getResourceNodeId).map(getPathParent))].filter(
          path => !this.navTreeResource.getNavigationBranch(path)?.active,
        ),
      );

      if (!this.navTreeResource.isOutdated(updated)) {
        this.navTreeResource.markTreeOutdated(updated);
      }
    };

    const remove = (key: string | ResourceKeyList<string>) => {
      ResourceKeyUtils.forEach(key, value => {
        const node = getResourceNodeId(value);
        const parent = getPathParent(node);

        if (!this.navTreeResource.getNavigationBranch(parent)?.active) {
          this.navTreeResource.deleteInNode(parent, [node]);
        }
      });
    };

    this.navNodeManagerService.onMove.addHandler(move);
    this.resourceManagerResource.onItemUpdate.addHandler(update);
    this.resourceManagerResource.onItemDelete.addHandler(remove);

    return () => {
      this.resourceManagerResource.onItemDelete.removeHandler(remove);
      this.resourceManagerResource.onItemUpdate.removeHandler(update);
      this.navNodeManagerService.onMove.removeHandler(move);
    };
  }
}
