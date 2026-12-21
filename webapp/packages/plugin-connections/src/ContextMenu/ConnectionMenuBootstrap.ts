/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  type ConnectionAuthProperties,
  ConnectionInfoProjectKey,
  type ConnectionInfoResource,
  type ConnectionsManagerService,
  type ConnectionsSettingsService,
  createConnectionParam,
  DATA_CONTEXT_CONNECTION,
  type DriverCatalogBootstrap,
  driverCatalogLoader,
  EConnectionFeature,
  type IConnectionLifecycleActions,
  type IRequireConnectionExecutorData,
  isConnectionNode,
} from '@cloudbeaver/core-connections';
import { Bootstrap } from '@cloudbeaver/core-di';
import type { CommonDialogService } from '@cloudbeaver/core-dialogs';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { NotificationService } from '@cloudbeaver/core-events';
import {
  DATA_CONTEXT_NAV_NODE,
  ENodeFeature,
  EObjectFeature,
  isConnectionFolder,
  type NavNode,
  type NavTreeResource,
  NodeManagerUtils,
} from '@cloudbeaver/core-navigation-tree';
import type { ServerConfigResource } from '@cloudbeaver/core-root';
import { getUniqueName } from '@cloudbeaver/core-utils';
import {
  ACTION_DELETE,
  type ActionService,
  type IActionHandlerOptions,
  menuExtractItems,
  MenuSeparatorItem,
  type MenuService,
} from '@cloudbeaver/core-view';
import { MENU_APP_ACTIONS } from '@cloudbeaver/plugin-top-app-bar';

import type { PublicConnectionFormService } from '../PublicConnectionForm/PublicConnectionFormService.js';
import { ACTION_CONNECTION_CHANGE_CREDENTIALS } from './Actions/ACTION_CONNECTION_CHANGE_CREDENTIALS.js';
import { ACTION_CONNECTION_CHANGE_DB_PASSWORD } from './Actions/ACTION_CONNECTION_CHANGE_DB_PASSWORD.js';
import { ACTION_CONNECTION_CLONE } from './Actions/ACTION_CONNECTION_CLONE.js';
import { ACTION_CONNECTION_DISCONNECT } from './Actions/ACTION_CONNECTION_DISCONNECT.js';
import { ACTION_CONNECTION_DISCONNECT_ALL } from './Actions/ACTION_CONNECTION_DISCONNECT_ALL.js';
import { ACTION_CONNECTION_EDIT } from './Actions/ACTION_CONNECTION_EDIT.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { MENU_CONNECTIONS } from './MENU_CONNECTIONS.js';
import { MENU_CONNECTION_SECURITY } from './MENU_CONNECTION_SECURITY.js';
import { type INodeDeletionSelectionActions, MENU_NAVIGATION_TREE_MANAGE, nodeDeletionPlanContext } from '@cloudbeaver/plugin-navigation-tree';

const ChangeDatabasePasswordDialog = importLazyComponent(() =>
  import('./ChangeDatabasePasswordDialog/ChangeDatabasePasswordDialog.js').then(module => module.ChangeDatabasePasswordDialog),
);

export class ConnectionMenuBootstrap extends Bootstrap {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly driverCatalogBootstrap: DriverCatalogBootstrap,
    private readonly connectionAuthProperties: ConnectionAuthProperties,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly actionService: ActionService,
    private readonly menuService: MenuService,
    private readonly publicConnectionFormService: PublicConnectionFormService,
    private readonly connectionsSettingsService: ConnectionsSettingsService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly localizationService: LocalizationService,
    private readonly commonDialogService: CommonDialogService,
    private readonly deletion: INodeDeletionSelectionActions,
    private readonly navTreeResource: NavTreeResource,
  ) {
    super();
  }

  override register(): void {
    this.registerWithConnectionActions(
      () => this.connectionsManagerService.createConnectionProjects.length > 0,
      () => this.connectionsManagerService.hasAnyConnection(true),
      ({ key, resetCredentials }) => this.connectionsManagerService.requireConnection(key, resetCredentials),
      {
        closeConnection: key => this.connectionsManagerService.closeConnectionAsync(key),
        closeAllConnections: () => this.connectionsManagerService.closeAllConnections(),
        deleteConnection: key => this.connectionsManagerService.deleteConnection(key),
      },
    );
  }

  registerWithConnectionActions(
    hasCreationProjects: () => boolean,
    hasConnectedProjectConnections: () => boolean,
    requireConnection: (data: IRequireConnectionExecutorData) => Promise<unknown>,
    lifecycleActions: IConnectionLifecycleActions,
    addAction: (handler: IActionHandlerOptions) => void = handler => this.actionService.addHandler(handler),
  ): void {
    addAction({
      id: 'connection-delete',
      menus: [MENU_NAVIGATION_TREE_MANAGE],
      actions: [ACTION_DELETE],
      contexts: [DATA_CONTEXT_NAV_NODE],
      isActionApplicable: context => isConnectionNode(context.get(DATA_CONTEXT_NAV_NODE)!),
      isHidden: context => !this.canDeleteConnection(context.get(DATA_CONTEXT_NAV_NODE)!),
      isDisabled: context => this.deletion.readIsDeleting() || !this.canDeleteConnection(context.get(DATA_CONTEXT_NAV_NODE)!),
      handler: this.deletion.deleteSelection,
    });

    addAction({
      id: 'database-object-delete',
      menus: [MENU_NAVIGATION_TREE_MANAGE],
      actions: [ACTION_DELETE],
      contexts: [DATA_CONTEXT_NAV_NODE],
      isActionApplicable: context => this.isDatabaseNode(context.get(DATA_CONTEXT_NAV_NODE)!),
      isHidden: context => !this.canDeleteObject(context.get(DATA_CONTEXT_NAV_NODE)!),
      isDisabled: context => this.deletion.readIsDeleting() || !this.canDeleteObject(context.get(DATA_CONTEXT_NAV_NODE)!),
      handler: this.deletion.deleteSelection,
    });

    this.deletion.registerPreparation(async (nodes, contexts, isAttached) => {
      const plan = contexts.getContext(nodeDeletionPlanContext);

      for (const node of nodes.filter(isConnectionNode)) {
        const key = node.projectId && node.objectId ? createConnectionParam(node.projectId, node.objectId) : undefined;
        const connection = key ? await this.connectionInfoResource.load(key).catch(() => undefined) : undefined;

        if (!isAttached()) {
          return;
        }

        const target = {
          node,
          type: 'plugin_connections_delete_connection',
          readOnly: connection?.features.includes(EConnectionFeature.readOnly),
          keepChildren: true,
        };

        // Readonly restricts database edits, not removal of the saved connection configuration.
        if (!key || !connection?.canDelete) {
          plan.exclude({ ...target, owner: 'connections', reason: 'plugin_navigation_tree_delete_unavailable' });
          continue;
        }

        plan.addOperation({
          id: `delete-connection:${node.uri}`,
          owner: 'connections',
          targets: [target],
          execute: async () => {
            const deleted = await lifecycleActions.deleteConnection(key);
            return [{ targetId: node.uri, status: deleted ? 'deleted' : 'cancelled' }];
          },
        });
      }

      for (const node of nodes.filter(node => this.isDatabaseNode(node))) {
        const key = node.projectId ? this.connectionInfoResource.getConnectionIdForNodeId(node.projectId, node.uri) : undefined;
        const connection = key ? await this.connectionInfoResource.load(key).catch(() => undefined) : undefined;

        if (!isAttached()) {
          return;
        }

        const readOnly = connection?.features.includes(EConnectionFeature.readOnly);
        const target = { node, type: 'plugin_connections_delete_database_object', readOnly };

        if ((key && !connection) || !this.canDeleteObject(node)) {
          plan.exclude({
            ...target,
            owner: 'database-objects',
            reason: readOnly ? 'plugin_connections_delete_read_only' : 'plugin_navigation_tree_delete_unavailable',
          });

          continue;
        }

        plan.addOperation({
          id: `delete-database-object:${node.uri}`,
          owner: 'database-objects',
          targets: [target],
          execute: async () => {
            await this.navTreeResource.deleteNode(node.uri);
            return [{ targetId: node.uri, status: 'deleted' }];
          },
        });
      }
    });

    this.addConnectionsMenuToTopAppBar(hasCreationProjects);

    this.menuService.addCreator({
      menus: [MENU_NAVIGATION_TREE_MANAGE],
      getItems: (context, items) => [...items, ACTION_CONNECTION_EDIT, ACTION_CONNECTION_CLONE],
    });

    this.menuService.addCreator({
      root: true,
      contexts: [DATA_CONTEXT_CONNECTION, DATA_CONTEXT_NAV_NODE],
      isApplicable: context => context.get(DATA_CONTEXT_NAV_NODE)!.objectFeatures.includes(EObjectFeature.dataSource),
      getItems: (context, items) => [...items, MENU_CONNECTION_SECURITY],
    });

    this.menuService.addCreator({
      menus: [MENU_CONNECTION_SECURITY],
      getItems: (context, items) => [...items, ACTION_CONNECTION_CHANGE_DB_PASSWORD],
    });

    this.menuService.setHandler({
      id: 'connection-security',
      menus: [MENU_CONNECTION_SECURITY],
      getLoader: context => {
        const connectionKey = context.get(DATA_CONTEXT_CONNECTION)!;

        return [
          this.connectionInfoResource.connectionLoader(() => connectionKey),
          driverCatalogLoader(this.driverCatalogBootstrap, () => this.connectionInfoResource.get(connectionKey)?.driverId),
        ];
      },
      isHidden: context => {
        const connectionKey = context.get(DATA_CONTEXT_CONNECTION)!;
        const connection = this.connectionInfoResource.get(connectionKey);

        if (!connection) {
          return true;
        }

        const driver = this.driverCatalogBootstrap.query({ driverId: connection.driverId })?.drivers[0];

        return !!driver?.anonymousAccess || !this.serverConfigResource.dbUserPasswordChangeEnabled || !connection.canEdit || !connection.connected;
      },
    });

    addAction({
      id: 'connection-change-db-password',
      menus: [MENU_CONNECTION_SECURITY],
      actions: [ACTION_CONNECTION_CHANGE_DB_PASSWORD],
      contexts: [DATA_CONTEXT_CONNECTION],
      handler: async context => {
        const connectionKey = context.get(DATA_CONTEXT_CONNECTION)!;

        await this.commonDialogService.open(ChangeDatabasePasswordDialog, {
          projectId: connectionKey.projectId,
          connectionId: connectionKey.connectionId,
        });
      },
    });

    this.menuService.addCreator({
      root: true,
      contexts: [DATA_CONTEXT_CONNECTION],
      getItems: (context, items) => [...items, ACTION_CONNECTION_CHANGE_CREDENTIALS, ACTION_CONNECTION_DISCONNECT, ACTION_CONNECTION_DISCONNECT_ALL],
      orderItems(context, items) {
        const disconnect = menuExtractItems(items, [ACTION_CONNECTION_DISCONNECT, ACTION_CONNECTION_DISCONNECT_ALL]);

        if (disconnect.length > 0) {
          return [...items, new MenuSeparatorItem(), ...disconnect];
        }

        return items;
      },
    });

    addAction({
      id: 'connection-menu-management',
      menus: [MENU_NAVIGATION_TREE_MANAGE],
      actions: [ACTION_CONNECTION_EDIT, ACTION_CONNECTION_CLONE],
      isActionApplicable: context => {
        const node = context.get(DATA_CONTEXT_NAV_NODE)!;

        return node.objectFeatures.includes(EObjectFeature.dataSource);
      },
      contexts: [DATA_CONTEXT_CONNECTION],
      isHidden: (context, action) => {
        const connectionKey = context.get(DATA_CONTEXT_CONNECTION)!;
        const connection = this.connectionInfoResource.get(connectionKey);

        if (!connection) {
          return true;
        }

        if (action === ACTION_CONNECTION_EDIT) {
          return !(connection.canEdit || connection.canViewSettings);
        }

        if (action === ACTION_CONNECTION_CLONE) {
          return !connection.canEdit;
        }

        return true;
      },
      handler: async (context, action) => {
        const connectionKey = context.get(DATA_CONTEXT_CONNECTION)!;
        const connection = await this.connectionInfoResource.load(connectionKey);

        switch (action) {
          case ACTION_CONNECTION_EDIT: {
            this.publicConnectionFormService.open(connection.projectId, { connectionId: connection.id });
            break;
          }
          case ACTION_CONNECTION_CLONE: {
            try {
              // Load all connections for the project first to ensure we have them all to generate a unique name for the cloned connection
              const projectConnections = await this.connectionInfoResource.load(ConnectionInfoProjectKey(connection.projectId));
              const connectionNames = projectConnections.map(connection => connection.name);
              const uniqueName = getUniqueName(
                connection.name.concat(` ${this.localizationService.translate('ui_copy').toLowerCase()}`),
                connectionNames,
              );

              if (!connection.nodePath) {
                this.notificationService.logException(new Error('Connection node path is undefined'), 'plugin_connections_connection_clone_error');
                return;
              }

              await this.connectionInfoResource.createFromNode(connection.projectId, connection.nodePath, uniqueName);
            } catch (exception: any) {
              this.notificationService.logException(exception, 'plugin_connections_connection_clone_error');
            }

            break;
          }
        }
      },
    });

    addAction({
      id: 'connection-management',
      actions: [ACTION_CONNECTION_CHANGE_CREDENTIALS, ACTION_CONNECTION_DISCONNECT, ACTION_CONNECTION_DISCONNECT_ALL],
      contexts: [DATA_CONTEXT_CONNECTION, DATA_CONTEXT_NAV_NODE],
      isActionApplicable: context => {
        const node = context.get(DATA_CONTEXT_NAV_NODE)!;

        return node.objectFeatures.includes(EObjectFeature.dataSource);
      },
      isHidden: (context, action) => {
        const connectionKey = context.get(DATA_CONTEXT_CONNECTION)!;
        const connection = this.connectionInfoResource.get(connectionKey);

        if (!connection) {
          return true;
        }

        if (action === ACTION_CONNECTION_DISCONNECT) {
          return !connection.connected;
        }

        if (action === ACTION_CONNECTION_DISCONNECT_ALL) {
          return !hasConnectedProjectConnections();
        }

        if (action === ACTION_CONNECTION_CHANGE_CREDENTIALS) {
          const auth = this.connectionAuthProperties.get(connectionKey);
          const driver = this.driverCatalogBootstrap.query({ driverId: connection.driverId })?.drivers[0];

          return !!driver?.anonymousAccess || !this.serverConfigResource.distributed || !!auth?.sharedCredentials;
        }

        return true;
      },
      getLoader: (context, action) => {
        const connectionKey = context.get(DATA_CONTEXT_CONNECTION)!;
        const loaders = [this.connectionInfoResource.connectionLoader(() => connectionKey, true)];

        if (action === ACTION_CONNECTION_CHANGE_CREDENTIALS) {
          loaders.push(driverCatalogLoader(this.driverCatalogBootstrap, () => this.connectionInfoResource.get(connectionKey)?.driverId));
        }

        if (action === ACTION_CONNECTION_CHANGE_CREDENTIALS) {
          loaders.push(this.connectionAuthProperties.loader(connectionKey));
        }

        return loaders;
      },
      handler: async (context, action) => {
        const connectionKey = context.get(DATA_CONTEXT_CONNECTION)!;
        const connection = await this.connectionInfoResource.load(connectionKey);

        switch (action) {
          case ACTION_CONNECTION_DISCONNECT: {
            await lifecycleActions.closeConnection(createConnectionParam(connection));
            break;
          }
          case ACTION_CONNECTION_DISCONNECT_ALL: {
            await lifecycleActions.closeAllConnections();
            break;
          }

          case ACTION_CONNECTION_CHANGE_CREDENTIALS: {
            await requireConnection({ key: { connectionId: connection.id, projectId: connection.projectId }, resetCredentials: true });
            break;
          }
        }
      },
    });
  }

  private isDatabaseNode(node: NavNode): boolean {
    return !isConnectionNode(node) && !isConnectionFolder(node) && NodeManagerUtils.isDatabaseObject(node.uri);
  }

  private canDeleteConnection(node: NavNode): boolean {
    const connection =
      node.projectId && node.objectId ? this.connectionInfoResource.get(createConnectionParam(node.projectId, node.objectId)) : undefined;

    return !!connection?.canDelete;
  }

  private canDeleteObject(node: NavNode): boolean {
    const connection = this.connectionInfoResource.getConnectionForNode(node.uri);

    return (
      !!node.features?.includes(ENodeFeature.canDelete) &&
      !connection?.features.includes(EConnectionFeature.readOnly) &&
      !connection?.features.includes(EConnectionFeature.restrictMetadataEdit)
    );
  }

  private addConnectionsMenuToTopAppBar(hasCreationProjects: () => boolean) {
    this.menuService.addCreator({
      menus: [MENU_APP_ACTIONS],
      getItems: (context, items) => [...items, MENU_CONNECTIONS],
    });

    this.menuService.setHandler({
      id: 'connections-menu-base',
      menus: [MENU_CONNECTIONS],
      isHidden: () => !hasCreationProjects() || this.connectionsSettingsService.disabled,
      isLabelVisible: () => false,
    });
  }
}
