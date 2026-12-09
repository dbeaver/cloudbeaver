/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';
import { action, makeObservable, observable, runInAction, toJS } from 'mobx';

import { ActiveUser, AppAuthentication, type AppAuthService, type UserInfoResource } from '@cloudbeaver/core-authentication';
import {
  Executor,
  ExecutorInterrupter,
  type IExecutorHandler,
  type IExecutorHandlersCollection,
  type ISyncExecutor,
  SyncExecutor,
} from '@cloudbeaver/core-executor';
import {
  NavigationTreeCache,
  NavNodeCatalog,
  type NavNodeInfoResource,
  type NavTreeResource,
  NodeManagerUtils,
} from '@cloudbeaver/core-navigation-tree';
import { ActiveProjects, ProjectCatalog, type ProjectInfoResource, type ProjectsService } from '@cloudbeaver/core-projects';
import {
  CachedMapAllKey,
  CachedMapResource,
  type CachedResourceIncludeArgs,
  type ICachedResourceMetadata,
  isResourceAlias,
  type ResourceKey,
  resourceKeyList,
  type ResourceKeyList,
  resourceKeyListAlias,
  resourceKeyListAliasFactory,
  ResourceKeyUtils,
} from '@cloudbeaver/core-resource';
import {
  DataSynchronization,
  type DataSynchronizationService,
  type IObjectSettingsEvent,
  type ObjectSettingsEventHandler,
  ObjectSettingsEvents,
  ServerEventId,
  SessionData,
  type SessionDataResource,
  type WorkspaceConfigEventHandler,
  WorkspaceConfigurationEvents,
} from '@cloudbeaver/core-root';
import {
  type AdminConnectionGrantInfo,
  type AdminConnectionSearchInfo,
  type ConnectionConfig,
  type GetUserConnectionsQueryVariables,
  type GraphQLService,
  GraphQLTransport,
  type InitConnectionMutationVariables,
  type ObjectPropertyInfo,
  type TestConnectionMutation,
  WsObjectSettingsType,
} from '@cloudbeaver/core-sdk';
import { schemaValidationError } from '@cloudbeaver/core-utils';

import { CONNECTION_INFO_PARAM_SCHEMA, type IConnectionInfoParams } from './CONNECTION_INFO_PARAM_SCHEMA.js';
import { type ConnectionInfoEventHandler, ConnectionInfoEvents, type IConnectionInfoEvent } from './ConnectionInfoEventHandler.js';
import {
  type ConnectionStateEventHandler,
  ConnectionStateEvents,
  type IWsDataSourceConnectEvent,
  type IWsDataSourceDisconnectEvent,
} from './ConnectionStateEventHandler.js';
import type { DatabaseConnection } from './DatabaseConnection.js';
import { DatabaseDrivers, type DBDriverResource } from './DBDriverResource.js';
import { parseConnectionKey } from './parseConnectionKey.js';

export type Connection = DatabaseConnection;
export type ConnectionInitConfig = InitConnectionMutationVariables;
export type ConnectionInfoIncludes = Omit<GetUserConnectionsQueryVariables, 'id'>;

export const NEW_CONNECTION_SYMBOL = Symbol('new-connection');

export type NewConnection = Connection & { [NEW_CONNECTION_SYMBOL]: boolean; timestamp: number };

export const ConnectionInfoProjectKey = resourceKeyListAliasFactory('@connection-info/projects', (...projectIds: string[]) => ({ projectIds }));

export const ConnectionInfoActiveProjectKey = resourceKeyListAlias('@connection-info/projects-active');

export interface IConnectionInfoMetadata extends ICachedResourceMetadata {
  connecting?: boolean;
}

export class ConnectionInfoResource extends CachedMapResource<IConnectionInfoParams, Connection, ConnectionInfoIncludes, IConnectionInfoMetadata> {
  static readonly acquire = Effect.gen(function* acquireConnectionInfo() {
    const graphQL = yield* GraphQLTransport;
    const synchronization = yield* DataSynchronization;
    const workspaceEvents = yield* WorkspaceConfigurationEvents;
    const session = yield* SessionData;
    const infoEvents = yield* ConnectionInfoEvents;
    const stateEvents = yield* ConnectionStateEvents;
    const objectSettingsEvents = yield* ObjectSettingsEvents;
    const drivers = yield* DatabaseDrivers;
    const auth = yield* AppAuthentication;
    const user = yield* ActiveUser;
    const projectInfo = yield* ProjectCatalog;
    const activeProjects = yield* ActiveProjects;
    const navNodes = yield* NavNodeCatalog;
    const navigationTree = yield* NavigationTreeCache;
    const scope = yield* Effect.scope;

    // Keep listener registration at first use, in the same scope as the shared cache.
    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeConnectionInfoResource() {
          const projects = yield* activeProjects.service;
          const navTree = yield* navigationTree.resource;
          const driverResource = yield* drivers.resource;

          return new ConnectionInfoResource(
            graphQL,
            projects,
            projectInfo,
            { requestSynchronization: (label, message) => Effect.runSync(synchronization.request(label, message)) },
            workspaceEvents,
            navNodes,
            driverResource,
            session,
            auth,
            infoEvents,
            stateEvents,
            user,
            navTree,
            objectSettingsEvents,
          );
        }),
        resource => Effect.sync(() => resource.releaseListeners()),
      ).pipe(Effect.provideService(Scope.Scope, scope)),
    );
  });

  readonly onConnectionCreate: Executor<Connection>;
  readonly onConnectionClose: ISyncExecutor<IConnectionInfoParams>;

  private sessionUpdate: boolean;
  private readonly nodeIdMap: Map<string, IConnectionInfoParams>;
  private readonly listeners: Array<() => void> = [];
  private closed = false;
  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly projectsService: ProjectsService,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly dataSynchronizationService: Pick<DataSynchronizationService, 'requestSynchronization'>,
    private readonly workspaceConfigEventHandler: WorkspaceConfigEventHandler,
    private readonly navNodeInfoResource: NavNodeInfoResource,
    dbDriverResource: DBDriverResource,
    sessionDataResource: SessionDataResource,
    appAuthService: AppAuthService,
    connectionInfoEventHandler: ConnectionInfoEventHandler,
    connectionStateEventHandler: ConnectionStateEventHandler,
    userInfoResource: UserInfoResource,
    private readonly navTreeResource: NavTreeResource,
    objectSettingsEventHandler: ObjectSettingsEventHandler,
  ) {
    super();

    this.onConnectionCreate = new Executor();
    this.onConnectionClose = new SyncExecutor();
    this.sessionUpdate = false;
    this.nodeIdMap = new Map();

    this.aliases.add(ConnectionInfoProjectKey, param => resourceKeyList(this.keys.filter(key => param.options.projectIds.includes(key.projectId))));

    this.aliases.add(ConnectionInfoActiveProjectKey, () =>
      resourceKeyList(this.keys.filter(key => projectsService.activeProjects.some(({ id }) => id === key.projectId))),
    );

    // in case when session was refreshed all data depended on connection info
    // should be refreshed by session update executor
    // it's prevents double nav tree refresh
    // this.onItemUpdate.addHandler(ExecutorInterrupter.interrupter(() => this.sessionUpdate));
    this.onItemDelete.addHandler(ExecutorInterrupter.interrupter(() => this.sessionUpdate));
    this.onConnectionCreate.addHandler(ExecutorInterrupter.interrupter(() => this.sessionUpdate));

    this.listen(dbDriverResource.onItemDelete, data => {
      const hiddenConnections = this.values.filter(connection => connection.driverId === data);
      this.delete(resourceKeyList(hiddenConnections.map(connection => createConnectionParam(connection))));
    });

    this.listen(userInfoResource.onUserChange, () => {
      this.clear();
    });

    this.listeners.push(appAuthService.subscribeAuthentication(this));
    this.listeners.push(this.sync(
      this.projectInfoResource,
      () => CachedMapAllKey,
      () => CachedMapAllKey,
    ));

    this.listen(this.projectsService.onActiveProjectChange, data => {
      if (data.type === 'after') {
        this.markOutdated(ConnectionInfoActiveProjectKey);
      }
    });

    this.listen(sessionDataResource.onDataOutdated, () => {
      this.sessionUpdate = true;
      this.markOutdated();
    });

    this.listen(navTreeResource.onNodeRename, data => {
      const connection = this.getConnectionForNode(data.newNodeId);

      if (connection) {
        this.markOutdated(createConnectionParam(connection));
      }
    });

    const offCreate = connectionInfoEventHandler.onEvent<ResourceKeyList<IConnectionInfoParams>>(
      ServerEventId.CbDatasourceCreated,
      async key => {
        const connections = await this.load(key);

        for (const connection of connections) {
          this.onConnectionCreate.execute(connection);
        }
      },
      data =>
        resourceKeyList(
          data.dataSourceIds.map<IConnectionInfoParams>(connectionId => ({
            projectId: data.projectId,
            connectionId,
          })),
        ),
      this,
    );

    const offWorkspace = this.workspaceConfigEventHandler.onEvent(
      ServerEventId.CbWorkspaceConfigChanged,
      () => {
        this.markOutdated(CachedMapAllKey);
      },
      undefined,
      this,
    );

    const offDisconnect = connectionStateEventHandler.onEvent<IWsDataSourceDisconnectEvent>(
      ServerEventId.CbDatasourceDisconnected,
      data => {
        const key: IConnectionInfoParams = {
          projectId: data.projectId,
          connectionId: data.connectionId,
        };

        if (this.isConnected(key) && !this.isConnecting(key)) {
          this.markOutdated(key);
        }
      },
      undefined,
      this,
    );

    const offConnect = connectionStateEventHandler.onEvent<IWsDataSourceConnectEvent>(
      ServerEventId.CbDatasourceConnected,
      data => {
        const key: IConnectionInfoParams = {
          projectId: data.projectId,
          connectionId: data.connectionId,
        };

        if (!this.isConnected(key) && !this.isConnecting(key)) {
          this.markOutdated(key);
        }
      },
      undefined,
      this,
    );

    const offUpdate = connectionInfoEventHandler.onEvent<ResourceKeyList<IConnectionInfoParams>>(
      ServerEventId.CbDatasourceUpdated,
      key => {
        const connectedKey = resourceKeyList<IConnectionInfoParams>([]);
        const disconnectedKey = resourceKeyList<IConnectionInfoParams>([]);

        for (const connectionKey of key) {
          if (this.isConnected(connectionKey)) {
            connectedKey.push(connectionKey);
          } else {
            disconnectedKey.push(connectionKey);
          }
        }

        if (disconnectedKey.length > 0) {
          this.updateFromEvent(disconnectedKey);
        }

        if (connectedKey.length === 0) {
          return;
        }

        const connection = this.get(connectedKey);
        this.dataSynchronizationService
          .requestSynchronization('connection', connection.map(connection => connection?.name).join('\n'))
          .then(state => {
            if (state && !this.closed) {
              this.updateFromEvent(connectedKey);
            }
          });
      },
      data =>
        resourceKeyList(
          data.dataSourceIds.map<IConnectionInfoParams>(connectionId => ({
            projectId: data.projectId,
            connectionId,
          })),
        ),
      this,
    );

    const offDelete = connectionInfoEventHandler.onEvent<IConnectionInfoEvent>(
      ServerEventId.CbDatasourceDeleted,
      data => {
        const key = resourceKeyList(
          data.dataSourceIds.map<IConnectionInfoParams>(connectionId => ({
            projectId: data.projectId,
            connectionId,
          })),
        );

        if (this.isConnected(key)) {
          const connection = this.get(key);
          this.dataSynchronizationService
            .requestSynchronization('connection', connection.map(connection => connection?.name).join('\n'))
            .then(state => {
              if (state && !this.closed) {
                this.delete(key);
              }
            });
        } else {
          this.delete(key);
        }
      },
      undefined,
      this,
    );

    const offSettingsUpdate = objectSettingsEventHandler.onEvent<IObjectSettingsEvent>(
      ServerEventId.CbObjectSettingsUpdated,
      this.syncConnectionSettings.bind(this),
      undefined,
      this,
    );

    const offSettingsDelete = objectSettingsEventHandler.onEvent<IObjectSettingsEvent>(
      ServerEventId.CbObjectSettingsDeleted,
      this.syncConnectionSettings.bind(this),
      undefined,
      this,
    );

    this.listeners.push(offCreate, offWorkspace, offDisconnect, offConnect, offUpdate, offDelete, offSettingsUpdate, offSettingsDelete);

    makeObservable<this, 'nodeIdMap'>(this, {
      nodeIdMap: observable,
      create: action,
      createFromNode: action,
      add: action,
    });
  }

  private listen<T, TResult>(
    executor: Pick<IExecutorHandlersCollection<T, TResult>, 'addHandler' | 'removeHandler'>,
    handler: IExecutorHandler<T, TResult>,
  ): void {
    executor.addHandler(handler);
    this.listeners.push(() => executor.removeHandler(handler));
  }

  private releaseListeners(): void {
    this.closed = true;

    for (const unsubscribe of this.listeners.splice(0).reverse()) {
      unsubscribe();
    }
  }

  /** After a session global update, connections and tree resources start loading concurrently,
   *  and there is a chance that the connection is already closed, but we are unaware of it.
   *  Use it when you want to be sure that connected status of the connection is valid,
   *  for example when you use it as an active flag inside the tree resource
   * */
  isSessionUpdate(): boolean {
    return this.sessionUpdate;
  }

  isConnecting(key: IConnectionInfoParams): boolean;
  isConnecting(key: ResourceKeyList<IConnectionInfoParams>): boolean;
  isConnecting(key: ResourceKey<IConnectionInfoParams>): boolean;
  isConnecting(key: ResourceKey<IConnectionInfoParams>): boolean {
    return [this.metadata.get(key)].flat().some(connection => connection?.connecting ?? false);
  }

  isConnected(key: IConnectionInfoParams): boolean;
  isConnected(key: ResourceKeyList<IConnectionInfoParams>): boolean;
  isConnected(key: ResourceKey<IConnectionInfoParams>): boolean;
  isConnected(key: ResourceKey<IConnectionInfoParams>): boolean {
    key = ResourceKeyUtils.toList(this.aliases.transformToKey(key));
    return this.get(key).every(connection => connection?.connected ?? false);
  }

  private async updateFromEvent(key: ResourceKeyList<IConnectionInfoParams>): Promise<void> {
    for (const connectionKey of key) {
      const currentConnection = this.get(connectionKey);
      const newConnection = await this.refresh(connectionKey);

      if (currentConnection?.nodePath !== newConnection?.nodePath) {
        if (currentConnection?.nodePath) {
          const parent = this.navNodeInfoResource.getParent(currentConnection.nodePath);

          if (parent) {
            this.navTreeResource.markOutdated(parent);
          }
        }

        if (newConnection?.nodePath) {
          await this.navNodeInfoResource.loadNodeParents(newConnection.nodePath);
          const parent = this.navNodeInfoResource.getParent(newConnection.nodePath);

          if (parent) {
            this.navTreeResource.markOutdated(parent);
          }
        }
      }
    }
  }

  getConnectionIdForNodeId(projectId: string, nodeId: string): IConnectionInfoParams | undefined {
    if (!NodeManagerUtils.isDatabaseObject(nodeId)) {
      return;
    }

    const node = this.navNodeInfoResource.get(nodeId);

    if (!node || !node.objectId) {
      return;
    }

    return createConnectionParam(projectId, node.objectId);
  }

  getConnectionForNode(nodeId: string): Connection | undefined {
    if (!NodeManagerUtils.isDatabaseObject(nodeId)) {
      return;
    }

    const node = this.navNodeInfoResource.get(nodeId);

    if (!node || !node.objectId || !node.projectId) {
      return;
    }

    const connectionEnd = nodeId.indexOf(node.objectId);

    if (connectionEnd === -1) {
      return;
    }

    const connectionPart = nodeId.substring(0, connectionEnd + node.objectId.length);
    const connectionId = this.nodeIdMap.get(connectionPart) || this.getConnectionIdForNodeId(node.projectId, nodeId);

    if (connectionId) {
      return this.get(connectionId);
    }

    return undefined;
  }

  async create(projectId: string, config: ConnectionConfig): Promise<Connection> {
    const { connection } = await this.graphQLService.sdk.createConnection({
      projectId: projectId,
      config,
    });

    if (config.hidden) {
      return connection;
    }

    return this.add(connection, true);
  }

  async searchDatabases(hosts: string | string[]): Promise<AdminConnectionSearchInfo[]> {
    const { databases } = await this.graphQLService.sdk.searchDatabases({ hosts });

    return databases;
  }

  async test(projectId: string, config: ConnectionConfig): Promise<TestConnectionMutation['connection']> {
    const { connection } = await this.graphQLService.sdk.testConnection({
      projectId,
      config,
    });

    return connection;
  }

  async createFromNode(projectId: string, nodeId: string, nodeName: string): Promise<Connection> {
    const { connection } = await this.graphQLService.sdk.createConnectionFromNode({
      projectId,
      nodePath: nodeId,
      config: { name: nodeName },
    });

    return this.add(connection);
  }

  async add(connection: Connection, isNew = false): Promise<Connection> {
    const key = createConnectionParam(connection);
    const exists = this.has(key);

    const newConnection: NewConnection = {
      ...connection,
      [NEW_CONNECTION_SYMBOL]: isNew,
      timestamp: Date.now(),
    };

    this.set(createConnectionParam(newConnection), newConnection);
    const observedConnection = this.get(key)!;

    if (!exists) {
      await this.onConnectionCreate.execute(observedConnection);
    }

    return observedConnection;
  }

  async loadAccessSubjects(connectionKey: IConnectionInfoParams): Promise<AdminConnectionGrantInfo[]> {
    const subjects = await this.performUpdate(connectionKey, [], async () => {
      const { subjects } = await this.graphQLService.sdk.getConnectionAccess({
        projectId: connectionKey.projectId,
        connectionId: connectionKey.connectionId,
      });

      this.onDataOutdated.execute(connectionKey);

      return subjects;
    });

    return subjects;
  }

  async addConnectionsAccess(connectionKey: IConnectionInfoParams, subjects: string[]): Promise<void> {
    await this.graphQLService.sdk.addConnectionsAccess({
      projectId: connectionKey.projectId,
      connectionIds: [connectionKey.connectionId],
      subjects,
    });
  }

  async deleteConnectionsAccess(connectionKey: IConnectionInfoParams, subjects: string[]): Promise<void> {
    await this.graphQLService.sdk.deleteConnectionsAccess({
      projectId: connectionKey.projectId,
      connectionIds: [connectionKey.connectionId],
      subjects,
    });
  }

  async init(config: ConnectionInitConfig): Promise<Connection> {
    const key: IConnectionInfoParams = { projectId: config.projectId, connectionId: config.connectionId };

    await this.performUpdate(key, [], async () => {
      const metadata = this.metadata.get(key);
      metadata.connecting = true;

      try {
        const { connection } = await this.graphQLService.sdk.initConnection({
          ...config,
        });

        this.set(createConnectionParam(connection), connection);
        this.onDataOutdated.execute(key);
      } finally {
        metadata.connecting = false;
      }
    });

    return this.get(key)!;
  }

  async update(key: IConnectionInfoParams, config: ConnectionConfig): Promise<DatabaseConnection> {
    const connection = await this.performUpdate(key, [], async () => {
      const { connection } = await this.graphQLService.sdk.updateConnection({
        projectId: key.projectId,
        config,
      });

      if (!config.hidden) {
        this.set(createConnectionParam(connection), connection);
        this.onDataOutdated.execute(key);
      }

      return connection;
    });

    return config.hidden ? connection : this.get(key)!;
  }

  async close(key: IConnectionInfoParams): Promise<Connection> {
    await this.performUpdate(key, [], async () => {
      const { connection } = await this.graphQLService.sdk.closeConnection({
        projectId: key.projectId,
        connectionId: key.connectionId,
      });

      runInAction(() => {
        this.set(createConnectionParam(connection), connection);
        this.onDataOutdated.execute(key);
      });
    });

    return this.get(key)!;
  }

  async getConnectionDriverProperties(projectId: string, config: ConnectionConfig): Promise<ObjectPropertyInfo[]> {
    const options = toJS(config);
    /* 
      We should not pass properties here. If we do, the values in ObjectPropertyInfo will be taken from the properties in the config.
      By deleting them, we always get the values that are actually saved on the server.
     */
    delete options.properties;

    const { properties } = await this.graphQLService.sdk.getConnectionDriverProperties({
      projectId,
      config: options,
    });

    return properties;
  }

  deleteConnection(key: IConnectionInfoParams): Promise<void>;
  deleteConnection(key: ResourceKeyList<IConnectionInfoParams>): Promise<void>;
  deleteConnection(key: ResourceKey<IConnectionInfoParams>): Promise<void>;
  async deleteConnection(key: ResourceKey<IConnectionInfoParams>): Promise<void> {
    key = this.aliases.transformToKey(key);
    await ResourceKeyUtils.forEachAsync(key, async key => {
      await this.performUpdate(key, [], async () => {
        await this.graphQLService.sdk.deleteConnection({ projectId: key.projectId, connectionId: key.connectionId });
      });

      this.delete(key);
    });

    this.onDataOutdated.execute(key);
  }

  cleanNewFlags(): void {
    for (const connection of this.data.values()) {
      (connection as NewConnection)[NEW_CONNECTION_SYMBOL] = false;
    }
  }

  override isKeyEqual(param: IConnectionInfoParams, second: IConnectionInfoParams): boolean {
    return isConnectionInfoParamEqual(param, second);
  }

  protected async loader(
    originalKey: ResourceKey<IConnectionInfoParams>,
    includes: CachedResourceIncludeArgs<Connection, ConnectionInfoIncludes>,
    refresh: boolean,
  ): Promise<Map<IConnectionInfoParams, Connection>> {
    const connectionsList: Connection[] = [];
    let removedConnections: IConnectionInfoParams[] = [];

    const parsed = parseConnectionKey({
      originalKey,
      aliases: this.aliases,
      isOutdated: this.isOutdated.bind(this),
      activeProjects: this.projectsService.activeProjects,
      refresh,
    });

    let { projectId } = parsed;
    const { projectIds, key } = parsed;

    await ResourceKeyUtils.forEachAsync(key, async connectionKey => {
      let connectionId: string | undefined;

      if (!isResourceAlias(connectionKey)) {
        projectId = connectionKey.projectId;
        connectionId = connectionKey.connectionId;
      }

      const { connections } = await this.graphQLService.sdk.getUserConnections({
        projectId,
        connectionId,
        projectIds,
      });

      if (connectionId && !connections.some(connection => connection.id === connectionId)) {
        throw new Error(`Connection is not found (${connectionId})`);
      }

      connectionsList.push(...connections);
    });

    runInAction(() => {
      if (isResourceAlias(key)) {
        removedConnections = ResourceKeyUtils.toList(this.aliases.transformToKey(key)).filter(
          filterKey => !connectionsList.some(connection => isConnectionInfoParamEqual(filterKey, createConnectionParam(connection))),
        );
      }

      this.delete(resourceKeyList(removedConnections));
      const keys = resourceKeyList(connectionsList.map(createConnectionParam));
      this.set(keys, connectionsList);
    });

    this.sessionUpdate = false;

    return this.data;
  }

  private async syncConnectionSettings(data: IObjectSettingsEvent): Promise<void> {
    if (data.smObjectType !== WsObjectSettingsType.Datasource || !data.projectId) {
      return;
    }

    const key = createConnectionParam(data.projectId, data.objectId);

    if (this.isConnected(key)) {
      const connection = this.get(key);
      const state = await this.dataSynchronizationService.requestSynchronization('connection', connection?.name ?? '');

      if (!state) {
        return;
      }
    }

    this.markOutdated(key);

    const connection = await this.load(key);

    if (connection.nodePath && connection.connected) {
      await this.navTreeResource.refreshNode(connection.nodePath);
    }
  }

  protected override dataSet(key: IConnectionInfoParams, value: Connection): void {
    const oldConnection = this.dataGet(key);

    if (value.nodePath) {
      this.nodeIdMap.set(value.nodePath, key);
    }

    super.dataSet(key, {
      ...oldConnection,
      ...value,
    });

    if (oldConnection?.connected && !value.connected) {
      this.onConnectionClose.execute(key);
    }
  }

  protected override dataDelete(key: IConnectionInfoParams): void {
    const connection = this.dataGet(key);

    if (connection?.nodePath) {
      this.nodeIdMap.delete(connection.nodePath);
    }

    super.dataDelete(key);
  }

  protected override resetDataToDefault(): void {
    super.resetDataToDefault();
    this.nodeIdMap.clear();
  }

  protected validateKey(key: IConnectionInfoParams): boolean {
    const parse = CONNECTION_INFO_PARAM_SCHEMA.safeParse(toJS(key));

    if (!parse.success) {
      this.logger.warn(`Invalid resource key ${(schemaValidationError(parse.error).toString(), { prefix: null })}`);
    }

    return parse.success;
  }
}

export class ConnectionInfo extends Context.Service<
  ConnectionInfo,
  {
    readonly resource: Effect.Effect<ConnectionInfoResource>;
    readonly get: (key: IConnectionInfoParams) => Effect.Effect<Connection | undefined>;
  }
>()('@cloudbeaver/core-connections/ConnectionInfo') {
  static readonly layer = Layer.effect(
    ConnectionInfo,
    Effect.map(ConnectionInfoResource.acquire, resource =>
      ConnectionInfo.of({
        resource,
        get: key => Effect.map(resource, cache => cache.get(key)),
      }),
    ),
  );
}

export function isConnectionInfoParamEqual(param: IConnectionInfoParams, second: IConnectionInfoParams): boolean {
  return param.projectId === second.projectId && param.connectionId === second.connectionId;
}

export function serializeConnectionParam(key: IConnectionInfoParams): string {
  return `${key.projectId}:${key.connectionId}`;
}

export function isNewConnection(connection: Connection | NewConnection): connection is NewConnection {
  return (connection as NewConnection)[NEW_CONNECTION_SYMBOL];
}

export function compareConnectionsInfo<T extends Pick<DatabaseConnection, 'name'>>(a: T, b: T): number {
  return a.name.localeCompare(b.name);
}

export function compareNewConnectionsInfo(a: DatabaseConnection, b: DatabaseConnection): number {
  if (isNewConnection(a) && isNewConnection(b)) {
    return b.timestamp - a.timestamp;
  }

  if (isNewConnection(b)) {
    return 1;
  }

  if (isNewConnection(a)) {
    return -1;
  }

  return 0;
}

export function createConnectionParam(connection: Pick<Connection, 'id' | 'projectId'>): IConnectionInfoParams;
export function createConnectionParam(connection: Connection): IConnectionInfoParams;
export function createConnectionParam(projectId: string, connectionId: string): IConnectionInfoParams;

export function createConnectionParam(
  projectIdOrConnection: string | Connection | Pick<Connection, 'id' | 'projectId'>,
  connectionId?: string,
): IConnectionInfoParams {
  if (typeof projectIdOrConnection === 'object') {
    connectionId = projectIdOrConnection.id;
    projectIdOrConnection = projectIdOrConnection.projectId;
  }

  return {
    projectId: projectIdOrConnection,
    connectionId: connectionId!,
  };
}
