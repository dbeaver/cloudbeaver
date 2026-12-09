/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';
import { action, makeObservable, runInAction } from 'mobx';

import { ExecutorInterrupter, type IAsyncContextLoader, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import {
  type INodeNavigationData,
  NavigationTreeCache,
  NavNodeCatalog,
  type NavNodeInfoResource,
  NavNodeManagement,
  type NavNodeManagerService,
  type NavTreeResource,
  NODE_DATASOURCES_SEGMENT,
  NodeManagerUtils,
} from '@cloudbeaver/core-navigation-tree';
import { getProjectNodeId } from '@cloudbeaver/core-projects';
import { isResourceAlias, type ResourceKey, resourceKeyList, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { ServerEventId } from '@cloudbeaver/core-root';
import {
  ConnectionContainers,
  ConnectionInfo,
  type ConnectionInfoResource,
  ConnectionManagement,
  type ContainerResource,
  type ConnectionsManagerService,
  type Connection,
  ConnectionInfoActiveProjectKey,
  type IConnectionInfoParams,
  getConnectionParentId,
  createConnectionParam,
  type ConnectionFolderEventHandler,
  ConnectionFolderEvents,
  type IConnectionFolderEvent,
} from '@cloudbeaver/core-connections';
import { type NavigationTreeService, NavigationTreeView } from '@cloudbeaver/plugin-navigation-tree';
import { getPathParent, getPathParts } from '@cloudbeaver/core-utils';

export class ConnectionNavNodeService {
  static readonly acquire = Effect.gen(function* acquireConnectionNavigationNodes() {
    const connections = yield* ConnectionInfo;
    const navigationTree = yield* NavigationTreeCache;
    const containers = yield* ConnectionContainers;
    const nodes = yield* NavNodeCatalog;
    const navigation = yield* NavNodeManagement;
    const view = yield* NavigationTreeView;
    const management = yield* ConnectionManagement;
    const folderEvents = yield* ConnectionFolderEvents;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeConnectionNavNodeService() {
          const connectionInfo = yield* connections.resource;
          const tree = yield* navigationTree.resource;
          const containerResource = yield* containers.resource;
          const nodeManager = yield* navigation;
          const treeView = yield* view;
          const connectionManager = yield* management.service;
          const folderHandler = yield* folderEvents;

          return new ConnectionNavNodeService(connectionInfo, tree, containerResource, nodes, nodeManager, treeView, connectionManager, folderHandler);
        }),
        nodes => Effect.sync(() => nodes.releaseListeners()),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly onNodeOutdated = this.navNodeOutdateHandler.bind(this);
  private readonly beforeTreeLoad = this.preloadConnectionInfo.bind(this);
  private readonly onNavigate = this.navigateHandler.bind(this);
  private readonly folderSubscriptions: Array<() => void> = [];
  private readonly releaseCacheLinks: () => void;

  constructor(
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly navTreeResource: NavTreeResource,
    private readonly containerResource: ContainerResource,
    private readonly navNodeInfoResource: NavNodeInfoResource,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly navigationTreeService: NavigationTreeService,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly connectionFolderEventHandler: ConnectionFolderEventHandler,
  ) {
    makeObservable<this, 'connectionUpdateHandler' | 'connectionRemoveHandler' | 'connectionCreateHandler'>(this, {
      connectionUpdateHandler: action.bound,
      connectionRemoveHandler: action.bound,
      connectionCreateHandler: action.bound,
    });

    this.connectionInfoResource.onDataOutdated.addHandler(this.connectionUpdateHandler); // duplicates onItemAdd in some cases
    this.connectionInfoResource.onItemUpdate.addHandler(this.connectionUpdateHandler);
    this.connectionInfoResource.onItemDelete.addHandler(this.connectionRemoveHandler);
    this.connectionInfoResource.onConnectionCreate.addHandler(this.connectionCreateHandler);
    this.navNodeInfoResource.onDataOutdated.addHandler(this.onNodeOutdated);

    const stopPreload = this.navTreeResource.subscribeBeforeLoad(this.beforeTreeLoad);

    this.navNodeManagerService.navigator.addHandler(this.onNavigate);

    const disconnect = this.connectionInfoResource.connect(this.navTreeResource);
    this.releaseCacheLinks = () => {
      disconnect();
      stopPreload();
    };

    const created = this.connectionFolderEventHandler.onEvent<IConnectionFolderEvent>(
      ServerEventId.CbDatasourceFolderCreated,
      data => {
        const parents = data.nodePaths.map(nodeId => this.resolveParent(nodeId));

        this.navTreeResource.markOutdated(resourceKeyList(parents));
      },
      undefined,
      this.navTreeResource,
    );

    const deleted = this.connectionFolderEventHandler.onEvent<IConnectionFolderEvent>(
      ServerEventId.CbDatasourceFolderDeleted,
      data => {
        const parents = data.nodePaths.map(nodeId => this.resolveParent(nodeId));

        this.navTreeResource.deleteInNode(
          resourceKeyList(parents),
          data.nodePaths.map(value => [value]),
        );
      },
      undefined,
      this.navTreeResource,
    );

    const updated = this.connectionFolderEventHandler.onEvent<IConnectionFolderEvent>(
      ServerEventId.CbDatasourceFolderUpdated,
      data => {
        this.navTreeResource.markOutdated(resourceKeyList(data.nodePaths));
      },
      undefined,
      this.navTreeResource,
    );

    this.folderSubscriptions.push(created, deleted, updated);
  }

  private releaseListeners(): void {
    this.connectionInfoResource.onDataOutdated.removeHandler(this.connectionUpdateHandler);
    this.connectionInfoResource.onItemUpdate.removeHandler(this.connectionUpdateHandler);
    this.connectionInfoResource.onItemDelete.removeHandler(this.connectionRemoveHandler);
    this.connectionInfoResource.onConnectionCreate.removeHandler(this.connectionCreateHandler);
    this.navNodeInfoResource.onDataOutdated.removeHandler(this.onNodeOutdated);
    this.releaseCacheLinks();
    this.navNodeManagerService.navigator.removeHandler(this.onNavigate);

    for (const unsubscribe of this.folderSubscriptions) {
      unsubscribe();
    }
  }

  navigationNavNodeConnectionContext: IAsyncContextLoader<Connection | undefined, INodeNavigationData> = async (context, { nodeId }) => {
    await this.connectionInfoResource.load(ConnectionInfoActiveProjectKey);
    const connection = this.connectionInfoResource.getConnectionForNode(nodeId);

    return connection;
  };

  private async preloadConnectionInfo(key: ResourceKey<string>, context: IExecutionContextProvider<ResourceKey<string>>) {
    if (isResourceAlias(key)) {
      return;
    }

    if (!ResourceKeyUtils.some(key, key => NodeManagerUtils.isDatabaseObject(key))) {
      return;
    }

    await this.connectionInfoResource.load(ConnectionInfoActiveProjectKey);

    const notConnected = ResourceKeyUtils.some(key, key => {
      const connection = this.connectionInfoResource.getConnectionForNode(key);

      return !!connection && !connection.connected;
    });

    if (notConnected) {
      ExecutorInterrupter.interrupt(context);
      throw new Error('Connection not established');
    }
  }

  private connectionUpdateHandler(key: ResourceKey<IConnectionInfoParams>) {
    runInAction(() => {
      let connectionInfos = this.connectionInfoResource.get(key);
      const outdatedTrees: string[] = [];
      const closedConnections: string[] = [];

      connectionInfos = Array.isArray(connectionInfos) ? connectionInfos : [connectionInfos];

      for (const connectionInfo of connectionInfos) {
        if (!connectionInfo?.nodePath) {
          return;
        }

        const node = this.navNodeInfoResource.get(connectionInfo.nodePath);
        const parentId = getConnectionParentId(connectionInfo.projectId, connectionInfo.folder); // new parent

        if (!connectionInfo.connected) {
          closedConnections.push(connectionInfo.nodePath);
          outdatedTrees.push(connectionInfo.nodePath);
        }

        const folderId = node?.parentId; // current parent

        if (folderId && !outdatedTrees.includes(folderId)) {
          outdatedTrees.push(folderId);
        }

        if (!outdatedTrees.includes(parentId)) {
          outdatedTrees.push(parentId);
        }
      }

      if (closedConnections.length > 0) {
        const key = resourceKeyList(closedConnections);

        if (this.navTreeResource.has(key)) {
          this.navTreeResource.delete(key);
        }
      }

      if (outdatedTrees.length > 0) {
        const key = resourceKeyList(outdatedTrees);
        this.navTreeResource.markOutdated(key);
      }
    });
  }

  private connectionRemoveHandler(key: ResourceKeySimple<IConnectionInfoParams>) {
    runInAction(() => {
      ResourceKeyUtils.forEach(key, key => {
        const connectionInfo = this.connectionInfoResource.get(key);

        if (!connectionInfo) {
          return;
        }

        const nodePath = connectionInfo.nodePath ?? NodeManagerUtils.connectionIdToConnectionNodeId(key.projectId, key.connectionId);

        const node = this.navNodeInfoResource.get(nodePath);
        const folder = node?.parentId ?? getProjectNodeId(key.projectId);
        const parents = this.navNodeInfoResource.getParents(folder);

        for (let i = parents.length - 1; i >= 0; i--) {
          const parent = parents[i]!;
          const children = this.navTreeResource.get(parent) ?? [];

          if (children.length > 1) {
            this.navTreeResource.markOutdated(parent);
            break;
          }
        }

        if (nodePath) {
          this.navTreeResource.deleteInNode(folder, [nodePath]);
        }
      });
    });
  }

  private async connectionCreateHandler(connection: Connection) {
    if (!connection.nodePath) {
      return;
    }

    try {
      const parentId = getConnectionParentId(connection.projectId, connection.folder);

      await this.navTreeResource.waitLoad();

      if (!this.navTreeResource.has(parentId)) {
        await this.navNodeInfoResource.loadNodeParents(parentId);
        const parents = this.navNodeInfoResource.getParents(parentId);

        // allows to preload missing folders
        const loadingPath = [...parents, parentId];

        for (let i = 0; i < loadingPath.length - 1; i++) {
          const parent = loadingPath[i]!;
          const nextParent = loadingPath[i + 1]!;
          const children = this.navTreeResource.get(parent) ?? [];

          if (!children.includes(nextParent)) {
            this.navTreeResource.markOutdated(parent);
            break;
          }
        }

        const preloaded = await this.navTreeResource.preloadNodeParents(parents, parentId);

        if (!preloaded) {
          return;
        }
      }

      let children = this.navTreeResource.get(parentId);

      if (!children || children.includes(connection.nodePath)) {
        return;
      }

      const connectionNode = await this.navNodeInfoResource.load(connection.nodePath);
      await this.navTreeResource.waitLoad();

      this.navNodeInfoResource.setParent(connection.nodePath, parentId);

      children = this.navTreeResource.get(parentId);

      if (!children || children.includes(connection.nodePath)) {
        return; // double check
      }

      let insertIndex = 0;

      const nodes = this.navNodeInfoResource.get(resourceKeyList(children));

      for (const node of nodes) {
        if (!node?.folder && node?.name?.localeCompare(connectionNode.name!) === 1) {
          break;
        }

        insertIndex++;
      }

      this.navTreeResource.insertToNode(parentId, insertIndex, connection.nodePath);
    } finally {
      await this.navNodeInfoResource.loadNodeParents(connection.nodePath);
      await this.navigationTreeService.showNode(connection.nodePath);
    }
  }

  private async navigateHandler({ nodeId }: INodeNavigationData, contexts: IExecutionContextProvider<INodeNavigationData>): Promise<void> {
    let connection: Connection | undefined | null = await contexts.getContext(this.navigationNavNodeConnectionContext);

    if (NodeManagerUtils.isDatabaseObject(nodeId) && connection) {
      connection = await this.connectionsManagerService.requireConnection(createConnectionParam(connection));

      if (!connection?.connected) {
        ExecutorInterrupter.interrupt(contexts);
      }
    }
  }

  private navNodeOutdateHandler(key: ResourceKey<string>) {
    const outdateKeys = this.containerResource.entries
      .filter(([_, value]) =>
        ResourceKeyUtils.some(
          key,
          key =>
            value.parentNode?.uri === key ||
            value.catalogList.some(catalog => catalog.catalog?.uri === key || catalog.schemaList.some(schema => schema?.uri === key)) ||
            value.schemaList.some(schema => schema?.uri === key),
        ),
      )
      .map(([key]) => key);

    this.containerResource.markOutdated(resourceKeyList(outdateKeys));
  }

  private resolveParent(nodeId: string): string {
    const parent = getPathParent(nodeId);
    const path = getPathParts(NodeManagerUtils.getPlainPath(parent));

    if (path.length === 2 && path[1] === NODE_DATASOURCES_SEGMENT) {
      return getPathParent(parent);
    }

    return parent;
  }
}

export class ConnectionNavigationNodes extends Context.Service<ConnectionNavigationNodes, Effect.Effect<ConnectionNavNodeService>>()(
  '@cloudbeaver/plugin-connections/ConnectionNavigationNodes',
) {
  static readonly layer = Layer.effect(ConnectionNavigationNodes, ConnectionNavNodeService.acquire);
}
