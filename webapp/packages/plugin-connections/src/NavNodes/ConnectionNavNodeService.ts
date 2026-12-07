/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, makeObservable, runInAction } from 'mobx';

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import {
  ExecutorInterrupter,
  type IAsyncContextLoader,
  type IExecutionContextProvider,
  type IExecutorHandler,
  type IExecutorHandlersCollection,
} from '@cloudbeaver/core-executor';
import {
  type INodeNavigationData,
  NavNodeManagerService,
  NavTreeResource,
  NODE_DATASOURCES_SEGMENT,
  NodeManagerUtils,
  verifiedNavigationListingContext,
} from '@cloudbeaver/core-navigation-tree';
import { getProjectNodeId } from '@cloudbeaver/core-projects';
import { isResourceAlias, type ResourceKey, resourceKeyList, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { ServerEventId } from '@cloudbeaver/core-root';
import {
  ConnectionInfoResource,
  connectionCreateReceipt,
  ConnectionsManagerService,
  type Connection,
  ConnectionInfoActiveProjectKey,
  type IConnectionInfoParams,
  getConnectionParentId,
  createConnectionParam,
  ConnectionFolderEventHandler,
  type IConnectionFolderEvent,
} from '@cloudbeaver/core-connections';
import { NavigationTreeService } from '@cloudbeaver/plugin-navigation-tree';
import { getPathParent, getPathParts } from '@cloudbeaver/core-utils';

@injectable(() => [
  ConnectionInfoResource,
  NavTreeResource,
  NavNodeManagerService,
  NavigationTreeService,
  ConnectionsManagerService,
  ConnectionFolderEventHandler,
])
export class ConnectionNavNodeService extends Bootstrap {
  private readonly attachHandlers: (current: () => boolean, retain: (release: () => void) => void) => void;
  private releases?: Array<() => void>;

  constructor(
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly navTreeResource: NavTreeResource,
    navNodeManagerService: NavNodeManagerService,
    private readonly navigationTreeService: NavigationTreeService,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly connectionFolderEventHandler: ConnectionFolderEventHandler,
  ) {
    super();
    makeObservable<this, 'connectionUpdateHandler' | 'connectionRemoveHandler' | 'connectionCreateHandler'>(this, {
      connectionUpdateHandler: action.bound,
      connectionRemoveHandler: action.bound,
      connectionCreateHandler: action.bound,
    });

    const attachOutdated = captureHandlerSlot(connectionInfoResource.onDataOutdated);
    const attachUpdate = captureHandlerSlot(connectionInfoResource.onItemUpdate);
    const attachRemove = captureHandlerSlot(connectionInfoResource.onItemDelete);
    const attachCreate = captureHandlerSlot(connectionInfoResource.onConnectionCreate);
    const attachPreload = captureHandlerSlot(navTreeResource.beforeLoad);
    const attachNavigate = captureHandlerSlot(navNodeManagerService.navigator);

    this.attachHandlers = (current, retain) => {
      retain(attachOutdated(key => current() && this.connectionUpdateHandler(key)));
      retain(attachUpdate(key => current() && this.connectionUpdateHandler(key)));
      retain(attachRemove(key => current() && this.connectionRemoveHandler(key)));
      retain(attachCreate((connection, context) => this.connectionCreateHandler(connection, context, current)));
      retain(attachPreload((key, context) => this.preloadConnectionInfo(key, context, current)));
      retain(attachNavigate((data, context) => this.navigateHandler(data, context, current)));
    };
  }

  override register(): void {
    if (this.releases) {
      return;
    }

    const releases: Array<() => void> = [];
    this.releases = releases;
    const current = () => this.releases === releases;
    this.attachHandlers(current, release => releases.push(release));
    const onFolderEvent = (id: ServerEventId, handler: (data: IConnectionFolderEvent) => void) => {
      releases.push(
        this.connectionFolderEventHandler.onEvent<IConnectionFolderEvent>(id, data => {
          if (current()) {
            handler(data);
          }
        }),
      );
    };

    onFolderEvent(ServerEventId.CbDatasourceFolderCreated, data => {
      const parents = data.nodePaths.map(nodeId => this.resolveParent(nodeId));
      this.navTreeResource.markOutdated(resourceKeyList(parents));
    });

    onFolderEvent(ServerEventId.CbDatasourceFolderDeleted, data => {
      const parents = data.nodePaths.map(nodeId => this.resolveParent(nodeId));

      this.navTreeResource.deleteInNode(
        resourceKeyList(parents),
        data.nodePaths.map(value => [value]),
      );
    });

    onFolderEvent(ServerEventId.CbDatasourceFolderUpdated, data => {
      this.navTreeResource.markOutdated(resourceKeyList(data.nodePaths));
    });
  }

  protected override dispose(): void {
    const releases = this.releases;
    this.releases = undefined;

    for (const release of releases?.reverse() ?? []) {
      release();
    }
  }

  navigationNavNodeConnectionContext: IAsyncContextLoader<Connection | undefined, INodeNavigationData> = async (context, { nodeId }) => {
    await this.connectionInfoResource.load(ConnectionInfoActiveProjectKey);
    const connection = this.connectionInfoResource.getConnectionForNode(nodeId);

    return connection;
  };

  private async preloadConnectionInfo(
    key: ResourceKey<string>,
    context: IExecutionContextProvider<ResourceKey<string>>,
    current: () => boolean,
  ): Promise<void> {
    if (!current()) {
      ExecutorInterrupter.interrupt(context);
      return;
    }

    const partition = context.getContext(verifiedNavigationListingContext)?.partition;

    if (partition && partition.projectId !== null && partition.connectionId !== null) {
      return;
    }

    if (isResourceAlias(key)) {
      return;
    }

    if (!ResourceKeyUtils.some(key, key => NodeManagerUtils.isDatabaseObject(key))) {
      return;
    }

    if (!(await loadWhileRegistered(() => this.connectionInfoResource.load(ConnectionInfoActiveProjectKey), context, current))) {
      return;
    }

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

        const node = this.navTreeResource.getNode(connectionInfo.nodePath);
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

        const node = this.navTreeResource.getNode(nodePath);
        const folder = node?.parentId ?? getProjectNodeId(key.projectId);
        const parents = this.navTreeResource.getNodeParents(folder);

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

  private async connectionCreateHandler(connection: Connection, context: IExecutionContextProvider<Connection>, current: () => boolean) {
    if (!current() || !connection.nodePath) {
      return;
    }

    const receipt = context.getContext(connectionCreateReceipt);
    await this.navigationTreeService.showCreatedNode(connection.nodePath, {
      current: () => current() && (receipt?.current() ?? true),
      track: receipt?.track,
    });
  }

  private async navigateHandler(
    { nodeId }: INodeNavigationData,
    contexts: IExecutionContextProvider<INodeNavigationData>,
    current: () => boolean,
  ): Promise<void> {
    const connection = await loadWhileRegistered(() => contexts.getContext(this.navigationNavNodeConnectionContext), contexts, current);

    if (NodeManagerUtils.isDatabaseObject(nodeId) && connection) {
      const admitted = await loadWhileRegistered(
        () => this.connectionsManagerService.requireConnection(createConnectionParam(connection)),
        contexts,
        current,
      );

      if (current() && !admitted?.connected) {
        ExecutorInterrupter.interrupt(contexts);
      }
    }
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

function captureHandlerSlot<T>(executor: IExecutorHandlersCollection<T>): (handler: IExecutorHandler<T>) => () => void {
  const earlier = new Set(executor.handlers);

  return handler => {
    runInAction(() => {
      const index = executor.handlers.findIndex(existing => !earlier.has(existing));
      executor.addHandler(handler);

      if (index !== -1) {
        const appended = executor.handlers.indexOf(handler);

        if (appended > index) {
          executor.handlers.splice(appended, 1);
          executor.handlers.splice(index, 0, handler);
        }
      }
    });

    return () => executor.removeHandler(handler);
  };
}

async function loadWhileRegistered<A, T>(
  load: () => Promise<A>,
  context: IExecutionContextProvider<T>,
  current: () => boolean,
): Promise<A | undefined> {
  if (current()) {
    try {
      const result = await load();

      if (current()) {
        return result;
      }
    } catch (error) {
      if (current()) {
        throw error;
      }
    }
  }

  ExecutorInterrupter.interrupt(context);

  return undefined;
}
