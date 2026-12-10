/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { ConnectionInfoResource, EConnectionFeature } from '@cloudbeaver/core-connections';
import { DATA_CONTEXT_NAV_NODES, ENodeFeature, type NavNode, NavTreeResource, NavTreeSettingsService } from '@cloudbeaver/core-navigation-tree';
import { ACTION_DELETE, ActionService, MenuService } from '@cloudbeaver/core-view';
import { NodeDeletionService } from '@cloudbeaver/plugin-navigation-tree';

import { MENU_OBJECT_VIEWER_FOOTER } from './MENU_OBJECT_VIEWER_FOOTER.js';

export class ObjectPropertyTableFooterService {
  private readonly navTreeResource = inject(NavTreeResource);
  private readonly nodeDeletionService = inject(NodeDeletionService);
  private readonly navTreeSettingsService = inject(NavTreeSettingsService);
  private readonly menuService = inject(MenuService);
  private readonly actionService = inject(ActionService);
  private readonly connectionInfoResource = inject(ConnectionInfoResource);

  registerFooterActions() {
    this.menuService.addCreator({
      menus: [MENU_OBJECT_VIEWER_FOOTER],
      contexts: [DATA_CONTEXT_NAV_NODES],
      isApplicable: () => this.navTreeSettingsService.deleting,
      getItems: (_, items) => [...items, ACTION_DELETE],
    });

    this.actionService.addHandler({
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
          return this.nodeDeletionService.isDeleting || this.navTreeResource.isLoading() || !selected.some(node => this.canDelete(node));
        }

        return true;
      },
      handler: async (context, action) => {
        if (action === ACTION_DELETE) {
          const selected = context.get(DATA_CONTEXT_NAV_NODES)!();
          await this.nodeDeletionService.delete(selected);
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
