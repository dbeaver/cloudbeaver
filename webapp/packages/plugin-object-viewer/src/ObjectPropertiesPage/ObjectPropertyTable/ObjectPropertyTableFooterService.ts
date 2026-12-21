/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ConnectionInfoResource, EConnectionFeature } from '@cloudbeaver/core-connections';
import {
  DATA_CONTEXT_NAV_NODES,
  ENodeFeature,
  type NavNode,
  type NavTreeResource,
  type NavTreeSettingsService,
} from '@cloudbeaver/core-navigation-tree';
import { ACTION_DELETE, type ActionService, type IActionHandlerOptions, type MenuService } from '@cloudbeaver/core-view';
import type { INodeDeletionActions } from '@cloudbeaver/plugin-navigation-tree';

import { DATA_CONTEXT_OBJECT_TABLE_NAVIGATION_WRITE_PENDING } from './DATA_CONTEXT_OBJECT_TABLE_NAVIGATION_WRITE_PENDING.js';
import { MENU_OBJECT_VIEWER_FOOTER } from './MENU_OBJECT_VIEWER_FOOTER.js';

export class ObjectPropertyTableFooterService {
  constructor(
    private readonly navTreeResource: NavTreeResource,
    private readonly deletion: INodeDeletionActions,
    private readonly navTreeSettingsService: NavTreeSettingsService,
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {}

  registerFooterActions(addDeleteAction: (handler: IActionHandlerOptions) => void = handler => this.actionService.addHandler(handler)): void {
    this.menuService.addCreator({
      menus: [MENU_OBJECT_VIEWER_FOOTER],
      observation: this.deletion.observation,
      contexts: [DATA_CONTEXT_NAV_NODES],
      isApplicable: () => this.navTreeSettingsService.deleting,
      getItems: (_, items) => [...items, ACTION_DELETE],
    });

    addDeleteAction({
      id: 'object-viewer-footer-base',
      menus: [MENU_OBJECT_VIEWER_FOOTER],
      contexts: [DATA_CONTEXT_NAV_NODES],
      actions: [ACTION_DELETE],
      getActionInfo: (_, action) => {
        if (action === ACTION_DELETE) {
          return {
            ...action.info,
            icon: 'delete',
          };
        }

        return action.info;
      },
      isDisabled: (context, action) => {
        if (action === ACTION_DELETE) {
          const selected = context.get(DATA_CONTEXT_NAV_NODES)!();
          return (
            this.deletion.readIsDeleting() ||
            context.get(DATA_CONTEXT_OBJECT_TABLE_NAVIGATION_WRITE_PENDING) === true ||
            !selected.some(node => this.canDelete(node))
          );
        }

        return true;
      },
      handler: async (context, action) => {
        if (action === ACTION_DELETE && !this.navTreeResource.isWritePending()) {
          const selected = context.get(DATA_CONTEXT_NAV_NODES)!();
          await this.deletion.deleteNodes(selected);
        }
      },
    });
  }

  private canDelete(node: NavNode): boolean {
    const connection = this.connectionInfoResource.getConnectionForNode(node.uri);

    return (
      !!node.features?.includes(ENodeFeature.canDelete) &&
      !connection?.features.includes(EConnectionFeature.readOnly) &&
      !connection?.features.includes(EConnectionFeature.restrictMetadataEdit)
    );
  }
}
