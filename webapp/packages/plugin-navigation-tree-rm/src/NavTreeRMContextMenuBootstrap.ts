/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { RenameDialog } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';
import { DATA_CONTEXT_NAV_NODE, ENodeFeature, type NavNode } from '@cloudbeaver/core-navigation-tree';
import { isResourceOfType, type ProjectInfoResource, type ProjectInfoResourceType } from '@cloudbeaver/core-projects';
import {
  getRmResourceKey,
  isRMProjectNode,
  isRMResourceNode,
  NAV_NODE_TYPE_RM_FOLDER,
  NAV_NODE_TYPE_RM_RESOURCE,
  resourceManagerNavigationUri,
  type ResourceManagerResource,
} from '@cloudbeaver/core-resource-manager';
import { createPath, getPathParent } from '@cloudbeaver/core-utils';
import { ACTION_DELETE, ACTION_RENAME, type ActionService, type IActionHandlerOptions } from '@cloudbeaver/core-view';
import {
  DATA_CONTEXT_NAV_NODE_ACTIONS,
  type INodeDeletionSelectionActions,
  MENU_NAVIGATION_TREE_MANAGE,
  nodeDeletionPlanContext,
} from '@cloudbeaver/plugin-navigation-tree';
import type { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';

import { getResourceKeyFromNodeId } from './NavNodes/getResourceKeyFromNodeId.js';
import type { NavResourceNodeService } from './NavResourceNodeService.js';

export class NavTreeRMContextMenuBootstrap extends Bootstrap {
  constructor(
    private readonly actionService: ActionService,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
    private readonly navResourceNodeService: NavResourceNodeService,
    private readonly deletion: INodeDeletionSelectionActions,
    private readonly resourceManagerResource: ResourceManagerResource,
    private readonly resourceManagerService: ResourceManagerService,
  ) {
    super();
  }

  override register(addAction: (handler: IActionHandlerOptions) => void = handler => this.actionService.addHandler(handler)): void {
    addAction({
      id: 'resource-delete',
      menus: [MENU_NAVIGATION_TREE_MANAGE],
      actions: [ACTION_DELETE],
      contexts: [DATA_CONTEXT_NAV_NODE],
      isActionApplicable: context => this.isResource(context.get(DATA_CONTEXT_NAV_NODE)!),
      isHidden: context => !this.canDelete(context.get(DATA_CONTEXT_NAV_NODE)!),
      isDisabled: context => this.deletion.readIsDeleting() || !this.canDelete(context.get(DATA_CONTEXT_NAV_NODE)!),
      handler: this.deletion.deleteSelection,
    });

    this.deletion.registerPreparation((nodes, contexts) => {
      const plan = contexts.getContext(nodeDeletionPlanContext);

      for (const node of nodes.filter(node => this.isResource(node))) {
        const target = {
          node,
          type: node.folder ? 'ui_folder' : 'plugin_navigation_tree_rm_delete_resource',
          warning: node.folder ? 'plugin_navigation_tree_rm_delete_folder_warning' : undefined,
        };

        const key = getResourceKeyFromNodeId(node.uri);

        if (!key || !this.canDelete(node)) {
          plan.exclude({ ...target, owner: 'resource-manager', reason: 'plugin_navigation_tree_delete_unavailable' });
          continue;
        }

        plan.addOperation({
          id: `delete-resource:${node.uri}`,
          owner: 'resource-manager',
          targets: [target],
          execute: async () => {
            await this.resourceManagerResource.deleteResource(key);
            return [{ targetId: node.uri, status: 'deleted' }];
          },
        });
      }
    });

    addAction({
      id: 'nav-node-rm-handler',
      contexts: [DATA_CONTEXT_NAV_NODE],
      isActionApplicable: (context, action): boolean => {
        const node = context.get(DATA_CONTEXT_NAV_NODE)!;

        if (![NAV_NODE_TYPE_RM_RESOURCE, NAV_NODE_TYPE_RM_FOLDER].includes(node.nodeType as string)) {
          return false;
        }

        if (action === ACTION_RENAME) {
          return node.features?.includes(ENodeFeature.canRename) ?? false;
        }

        return false;
      },
      handler: async (context, action) => {
        const node = context.get(DATA_CONTEXT_NAV_NODE)!;
        const resourceKey = getResourceKeyFromNodeId(node.uri);

        if (!resourceKey) {
          return;
        }

        const key = getRmResourceKey(resourceKey);
        const project = this.projectInfoResource.get(key.projectId);

        let resourceType: ProjectInfoResourceType | undefined = undefined;

        if (project) {
          for (const type of project.resourceTypes) {
            if (isResourceOfType(type, node.uri)) {
              resourceType = type;
              break;
            }
          }
        }

        switch (action) {
          case ACTION_RENAME: {
            const actions = context.get(DATA_CONTEXT_NAV_NODE_ACTIONS);

            const save = async (newName: string) => {
              if (key.name !== newName && newName.trim().length) {
                if (resourceType && isRMResourceNode(node) && !node.folder) {
                  newName = this.projectInfoResource.getNameWithExtension(key.projectId, resourceType.id, newName);
                }

                try {
                  await this.navResourceNodeService.move(resourceKey, createPath(getPathParent(resourceKey), newName));
                  node.name = newName; // fix name flickering in tree
                } catch (exception: any) {
                  this.notificationService.logException(exception, 'app_navigationTree_node_rename_error');
                  return false;
                }
              }

              return true;
            };

            if (actions?.rename) {
              actions.rename(save);
            } else {
              const { status, result } = await this.commonDialogService.open(RenameDialog, {
                name: key.name ?? '',
                subTitle: key.name,
                objectName: node.nodeType || 'Object',
                icon: node.icon,
                validation: name => name.trim().length > 0,
              });

              if (status === DialogueStateResult.Resolved && result !== undefined) {
                save(result);
              }
            }

            break;
          }
        }
      },
    });
  }

  private isResource(node: NavNode): boolean {
    return [NAV_NODE_TYPE_RM_RESOURCE, NAV_NODE_TYPE_RM_FOLDER].includes(node.nodeType ?? '');
  }

  private canDelete(node: NavNode): boolean {
    if (isRMProjectNode(node)) {
      return false;
    }

    const project = node.projectId ? this.projectInfoResource.get(node.projectId) : undefined;
    const root = project?.resourceTypes.some(type => {
      const root = this.resourceManagerService.getRootFolder(project, type.id);
      return node.folder && root !== undefined && node.uri === resourceManagerNavigationUri(project.id, root);
    });

    return !root && !!node.features?.includes(ENodeFeature.canDelete) && !!getResourceKeyFromNodeId(node.uri);
  }
}
