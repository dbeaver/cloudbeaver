/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action, computed, createAtom, makeObservable, runInAction, toJS } from 'mobx';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import {
  ExecutionContext,
  Executor,
  ExecutorInterrupter,
  type IExecutorHandler,
  type IExecutorHandlersCollection,
  type ISyncExecutor,
  type ISyncContextLoader,
  SyncExecutor,
} from '@cloudbeaver/core-executor';
import { NavTreeResource, NodeManagerUtils } from '@cloudbeaver/core-navigation-tree';
import { ProjectInfoEventHandler, ProjectInfoResource, activeProjectMembership } from '@cloudbeaver/core-projects';
import {
  CachedMapAllKey,
  CachedResourceListEmptyKey,
  CachedResourceParamKey,
  type CachedResourceIncludeArgs,
  type IDataError,
  isResourceAlias,
  isResourceKeyList,
  ResourceAliases,
  type ResourceKey,
  type ResourceKeyAlias,
  type ResourceKeyFlat,
  resourceKeyList,
  type ResourceKeyList,
  resourceKeyListAlias,
  type ResourceKeyListAlias,
  type ResourceKeySimple,
  resourceKeyListAliasFactory,
  ResourceKeyUtils,
  ResourceLogger,
} from '@cloudbeaver/core-resource';
import {
  DataSynchronizationService,
  type IObjectSettingsEvent,
  ObjectSettingsEventHandler,
  ServerEventId,
  SessionEventSource,
  WorkspaceConfigEventHandler,
} from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { observeSessionReadiness } from '@cloudbeaver/core-root/Effect/state/sessionReadiness.js';
import { type GetUserConnectionsQueryVariables, type InitConnectionMutationVariables, WsObjectSettingsType } from '@cloudbeaver/core-sdk';
import { getFirstException, schemaValidationError, type ILoadableState } from '@cloudbeaver/core-utils';

import { CONNECTION_INFO_PARAM_SCHEMA, type IConnectionInfoParams } from './CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfoEventHandler, type IConnectionInfoEvent } from './ConnectionInfoEventHandler.js';
import { ConnectionStateEventHandler, type IWsDataSourceConnectEvent, type IWsDataSourceDisconnectEvent } from './ConnectionStateEventHandler.js';
import type { DatabaseConnection } from './DatabaseConnection.js';
import {
  bindConnectionInventory,
  connectionWork,
  confirmConnectionSynchronization,
  supersedeConnectionDeliveries,
  setConnectionActivationGap,
  captureDatasourceReceipt,
  type DatasourceReceiptKind,
  captureConnectionAdmission,
  invalidateConnectionInventory,
  connectionListStatusId,
  readConnectionInventory,
  type ConnectionRequest,
  type IConnectionInventoryInputs,
} from './Effect/state/connectionInventory.js';
import {
  initializeDatabaseConnection,
  closeDatabaseConnection,
  createConnectionFromNode,
  acceptCreatedConnection,
  NEW_CONNECTION_SYMBOL,
} from './Effect/state/connectionCommands.js';
import { bindConnectionEvents } from './Effect/state/connectionReadDemand.js';
import { bindConnectionContainers } from './Effect/state/connectionContainers.js';
import { Effect, Exit, Scope } from 'effect';
import { Atom } from 'effect/reactivity';
import { ConnectionListCoverage, type ConnectionListScope } from './Effect/state/ConnectionListCoverage.js';
import {
  captureSessionReadFence,
  ConnectionReadAwaitingConsent,
  ConnectionReadSuperseded,
  connectionReadContinuity,
  type IConnectionReadFence,
  isConnectionReadBlocked,
} from './Effect/state/ConnectionReadContinuity.js';
import { connectionReadEpoch, ConnectionReadStatuses } from './Effect/state/ConnectionReadStatuses.js';
import {
  connectionForNodeSnapshot,
  connectionNodeIdentity,
  connectionRowIdentity,
  connectionRowSnapshot,
  ConnectionRows,
  invalidateProjectConnections,
} from './Effect/state/ConnectionRows.js';
import { ConnectionWorkLane } from './Effect/state/ConnectionWorkLane.js';
import { observeRemovedDrivers } from './Effect/state/observeRemovedDrivers.js';
import { getConnectionParentId } from './NavTree/getConnectionParentId.js';

export { ConnectionReadAwaitingConsent, ConnectionReadInterrupted } from './Effect/state/ConnectionReadContinuity.js';

export type Connection = DatabaseConnection;
export const connectionCreateReceipt: ISyncContextLoader<Pick<IDatasourceEventReceipt, 'current' | 'track'> | undefined, Connection> = () =>
  undefined;

export type ConnectionInitConfig = InitConnectionMutationVariables;
export type ConnectionInfoIncludes = Omit<GetUserConnectionsQueryVariables, 'id'>;

export { NEW_CONNECTION_SYMBOL } from './Effect/state/connectionCommands.js';

export type NewConnection = Connection & { [NEW_CONNECTION_SYMBOL]: boolean; timestamp: number };

export const ConnectionInfoProjectKey = resourceKeyListAliasFactory('@connection-info/projects', (...projectIds: string[]) => ({
  projectIds: [...new Set(projectIds)].sort(),
}));

export const ConnectionInfoActiveProjectKey = resourceKeyListAlias('@connection-info/projects-active');

interface IDatasourceEventReceipt {
  readonly key: IConnectionInfoParams;
  readonly current: () => boolean;
  readonly release: () => void;
  readonly track: (work: Promise<void>) => void;
}

interface ConnectionWorkGeneration {
  readonly session: EffectSession;
  readonly lane: ConnectionWorkLane;
  readonly coverage: ConnectionListCoverage;
  readonly rows: ConnectionRows;
  readonly statuses: ConnectionReadStatuses;
  readonly synchronizationRequests: Set<string>;
}

export { ConnectionReadSuperseded };

export { ConnectionCommandPublicationError } from './Effect/state/connectionCommands.js';

type ConnectionReadIncludes = CachedResourceIncludeArgs<Connection, ConnectionInfoIncludes>;

@injectable(() => [
  ProjectInfoResource,
  DataSynchronizationService,
  WorkspaceConfigEventHandler,
  ConnectionInfoEventHandler,
  ConnectionStateEventHandler,
  UserInfoResource,
  NavTreeResource,
  ObjectSettingsEventHandler,
  EffectCompatibilityBootstrap,
  ProjectInfoEventHandler,
  SessionEventSource,
])
export class ConnectionInfoResource {
  readonly onConnectionCreate: Executor<Connection>;
  readonly onConnectionClose: ISyncExecutor<IConnectionInfoParams>;
  readonly onClear = new SyncExecutor();
  readonly onItemUpdate = new SyncExecutor<ResourceKeySimple<IConnectionInfoParams>>(null);
  readonly onItemDelete = new SyncExecutor<ResourceKeySimple<IConnectionInfoParams>>(null);
  readonly onDataUpdate = new SyncExecutor<ResourceKey<IConnectionInfoParams>>(null);
  readonly onDataOutdated = new SyncExecutor<ResourceKey<IConnectionInfoParams>>(null);
  readonly onDataError = new SyncExecutor<IDataError<IConnectionInfoParams>>(null);
  readonly aliases: ResourceAliases<IConnectionInfoParams>;

  private readonly logger: ResourceLogger;

  private sessionUpdate: boolean;
  private clearRevision = 0;
  private work?: ConnectionWorkGeneration;
  private readonly listChanges = createAtom('Connection list coverage');
  private readonly rowChanges = createAtom('Connection rows');
  private readonly statusChanges = createAtom('Connection read statuses');
  private readonly readGaps = new Set<object>();
  private onConnectionActivationGap?: () => void;
  constructor(
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly dataSynchronizationService: DataSynchronizationService,
    private readonly workspaceConfigEventHandler: WorkspaceConfigEventHandler,
    private readonly connectionInfoEventHandler: ConnectionInfoEventHandler,
    private readonly connectionStateEventHandler: ConnectionStateEventHandler,
    private readonly userInfoResource: UserInfoResource,
    private readonly navTreeResource: NavTreeResource,
    private readonly objectSettingsEventHandler: ObjectSettingsEventHandler,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly projectEvents: ProjectInfoEventHandler,
    private readonly sessionEvents: SessionEventSource,
  ) {
    this.isEqual = this.isEqual.bind(this);
    this.isIntersect = this.isIntersect.bind(this);
    this.logger = new ResourceLogger(this.getName());
    this.aliases = new ResourceAliases(this.logger, this.validateKey.bind(this));
    this.onConnectionCreate = new Executor();
    this.onConnectionClose = new SyncExecutor();
    this.sessionUpdate = false;

    this.aliases.add(CachedResourceParamKey, () => CachedMapAllKey);
    this.aliases.add(CachedResourceListEmptyKey, () => resourceKeyList([]));
    this.aliases.add(CachedMapAllKey, () => resourceKeyList(this.listedKeys()));
    this.aliases.add(ConnectionInfoProjectKey, param => resourceKeyList(this.listedKeys(new Set(param.options.projectIds))));
    this.aliases.add(ConnectionInfoActiveProjectKey, () => resourceKeyList(this.listedKeys(new Set(this.activeProjectIds()))));

    makeObservable(this, {
      createFromNode: action,
      add: action,
      entries: computed,
      keys: computed,
      values: computed,
    });
  }

  attachCompatibilityHooks(scope: Scope.Scope, active: () => boolean): void {
    const retain = (release: () => void) => Effect.runSync(Scope.addFinalizer(scope, Effect.sync(release)));
    const attach = <T>(executor: IExecutorHandlersCollection<T>, callback: IExecutorHandler<T>) => {
      const handler: IExecutorHandler<T> = (data, context) => {
        if (active()) {
          return callback(data, context);
        }
      };

      retain(() => executor.removeHandler(handler));
      executor.addHandler(handler);
    };

    const attachInterrupter = <T>(executor: IExecutorHandlersCollection<T>, superseded?: IExecutorHandler<T, boolean>) => {
      const handler = ExecutorInterrupter.interrupter<T>((data, context) => (active() && this.sessionUpdate) || !!superseded?.(data, context));

      retain(() => executor.removeHandler(handler));
      executor.handlers.unshift(handler);
    };

    attachInterrupter(this.onItemDelete);
    attachInterrupter(this.onConnectionCreate, (_, context) => context.getContext(connectionCreateReceipt)?.current() === false);

    attach(this.userInfoResource.onUserChange, () => {
      this.clear();
    });

    attach(this.userInfoResource.onDataOutdated, () => this.markOutdated());
    attach(this.projectInfoResource.onDataOutdated, () => this.markOutdated(CachedMapAllKey));

    retain(
      observeSessionReadiness(this.effects.application, {
        invalidated: () => {
          if (active()) {
            this.sessionUpdate = true;
            this.markOutdated();
          }
        },
      }),
    );

    attach(this.navTreeResource.onNodeRename, data => {
      const connection = this.getConnectionForNode(data.newNodeId);

      if (connection) {
        this.markOutdated(createConnectionParam(connection));
      }
    });

    retain(
      this.connectionInfoEventHandler.onEvent<IConnectionInfoEvent>(ServerEventId.CbDatasourceCreated, event => {
        const key = this.datasourceKeys(event);

        return this.withDatasourceEvent(event, key, active, 'created', async (session, receipts) => {
          const confirmed: IDatasourceEventReceipt[] = [];

          await this.awaitDatasourceReads(session);
          const admitted = receipts.filter(receipt => receipt.current());

          if (admitted.length === 0) {
            return;
          }

          const current = () => admitted.every(receipt => receipt.current());
          const exact = resourceKeyList(admitted.map(receipt => receipt.key));

          try {
            if (await this.loadData(exact, false, undefined, { session, current, forceRead: true })) {
              confirmed.push(...admitted);
            }
          } catch (error) {
            if (!(error instanceof ConnectionReadSuperseded)) {
              throw error;
            }

            for (const receipt of admitted) {
              if (receipt.current()) {
                try {
                  if (await this.loadData(receipt.key, false, undefined, { session, current: receipt.current, forceRead: true })) {
                    confirmed.push(receipt);
                  }
                } catch (error) {
                  if (!(error instanceof ConnectionReadSuperseded)) {
                    throw error;
                  }
                }
              }
            }
          }

          const projectIds = [...new Set(confirmed.filter(receipt => receipt.current()).map(({ key }) => key.projectId))];

          if (projectIds.length > 0) {
            this.markOutdated(ConnectionInfoProjectKey(...projectIds));
          }

          for (const receipt of confirmed) {
            const connection = receipt.current() && this.get(receipt.key);

            if (connection) {
              await this.notifyConnectionCreated(connection, receipt);
            }
          }
        });
      }),
    );

    retain(
      this.workspaceConfigEventHandler.receiveConfigurationChanges(() =>
        this.receiveUnboundConnectionIngress(() => this.invalidateWorkspaceConnections()),
      ),
    );

    retain(
      this.connectionStateEventHandler.receiveStateChanges(event =>
        this.receiveUnboundConnectionIngress(() => this.invalidateConnectionState(event)),
      ),
    );

    retain(
      this.connectionInfoEventHandler.onEvent<IConnectionInfoEvent>(ServerEventId.CbDatasourceUpdated, event =>
        this.withDatasourceEvent(event, this.datasourceKeys(event), active, 'consent', async (session, receipts) => {
          const connected = receipts.filter(receipt => this.isConnected(receipt.key));
          const disconnected = receipts.filter(receipt => !connected.includes(receipt));
          const refresh = this.updateFromEvent(disconnected, session);
          const afterConsent = async () => {
            if (connected.length && (await this.confirmDatasourceEvent(session, connected))) {
              await this.updateFromEvent(connected, session);
            }
          };

          await Promise.allSettled([refresh, afterConsent()]).then(results => {
            for (const result of results) {
              if (result.status === 'rejected') {
                throw result.reason;
              }
            }
          });
        }),
      ),
    );

    retain(
      this.connectionInfoEventHandler.onEvent<IConnectionInfoEvent>(ServerEventId.CbDatasourceDeleted, data => {
        const key = this.datasourceKeys(data);

        return this.withDatasourceEvent(data, key, active, 'consent', async (session, receipts) => {
          if (!this.isConnected(key) || (await this.confirmDatasourceEvent(session, receipts))) {
            const admitted = receipts.filter(receipt => receipt.current());
            this.deleteRows(resourceKeyList(admitted.map(receipt => receipt.key)), target =>
              admitted.some(receipt => isConnectionInfoParamEqual(target, receipt.key) && receipt.current()),
            );
          }
        });
      }),
    );

    retain(this.objectSettingsEventHandler.receiveSettingsChanges(data => this.receiveUnboundObjectSettings(data, active)));
    const application = this.effects.application;
    retain(
      application.registry.subscribe(
        application.session,
        result => {
          if (this.work && !this.currentWork()) {
            runInAction(() => {
              const retired = this.work;
              this.work = undefined;
              this.cancelSynchronizationRequests(retired);
              this.statusChanges.reportChanged();
              this.rowChanges.reportChanged();
              this.listChanges.reportChanged();
            });
          }

          if (result._tag === 'Success' && result.value.active) {
            const session = result.value;
            session.registerIngress(bindConnectionInventory(session, this.inventoryInputs(session)));
            session.registerIngress(
              bindConnectionContainers(session, invalidate => {
                const invalidateNodes = (nodes: ResourceKey<string>) =>
                  invalidate((key, value) => {
                    if (isResourceAlias(nodes)) {
                      return true;
                    }

                    const nodePath = this.get(key)?.nodePath;

                    return ResourceKeyUtils.some(nodes, uri => {
                      const connection = this.getConnectionForNode(uri);
                      return !!(
                        (connection && isConnectionInfoParamEqual(key, createConnectionParam(connection))) ||
                        (nodePath !== undefined && (nodePath === uri || this.navTreeResource.getNodeParents(uri).includes(nodePath))) ||
                        value?.parentNode?.uri === uri ||
                        value?.catalogList.some(item => item.catalog.uri === uri || item.schemaList.some(schema => schema.uri === uri)) ||
                        value?.schemaList.some(schema => schema.uri === uri)
                      );
                    });
                  });

                this.navTreeResource.onDataOutdated.addHandler(invalidateNodes);
                this.navTreeResource.onNodesDeleted.addHandler(invalidateNodes);

                return () => {
                  this.navTreeResource.onDataOutdated.removeHandler(invalidateNodes);
                  this.navTreeResource.onNodesDeleted.removeHandler(invalidateNodes);
                };
              }),
            );

            this.startDriverRemovalObserver(session);
          }
        },
        { immediate: true },
      ),
    );

    retain(
      bindConnectionEvents(this.effects.application, [
        this.connectionInfoEventHandler,
        this.connectionStateEventHandler,
        this.workspaceConfigEventHandler,
        this.objectSettingsEventHandler,
        this.projectEvents,
      ]),
    );
  }

  observeConnectionActivationGaps(missed: () => void): () => void {
    if (this.onConnectionActivationGap) {
      throw new Error('Connection activation gaps are already observed');
    }

    const scope = Scope.makeUnsafe('sequential');
    const close = () => Effect.runSync(Scope.close(scope, Exit.void));
    this.onConnectionActivationGap = missed;

    try {
      for (const handler of [this.connectionStateEventHandler, this.workspaceConfigEventHandler, this.objectSettingsEventHandler]) {
        const release = handler.acquireDemand();
        Effect.runSync(Scope.addFinalizer(scope, Effect.sync(release)));
      }
    } catch (error) {
      this.onConnectionActivationGap = undefined;
      close();
      throw error;
    }

    return () => {
      if (this.onConnectionActivationGap === missed) {
        this.onConnectionActivationGap = undefined;
        close();
      }
    };
  }

  private receiveUnboundConnectionIngress(fallback: () => void): void {
    const missed = this.onConnectionActivationGap;

    if (!missed) {
      fallback();
      return;
    }

    const session = this.effects.applicationIfInitialized?.current;
    missed();

    if (session?.active && this.effects.applicationIfInitialized?.current === session && this.onConnectionActivationGap === missed) {
      fallback();
    }
  }

  reflectConnectionReadGap(session: EffectSession): void {
    if (this.readGaps.size && session.active && session === this.effects.applicationIfInitialized?.current) {
      setConnectionActivationGap(session, true);
    }
  }

  beginConnectionReadGap(): () => void {
    const gap = {};
    this.readGaps.add(gap);
    const session = this.effects.applicationIfInitialized?.current;

    if (session?.active && this.readGaps.size === 1) {
      setConnectionActivationGap(session, true);
    }

    return () => {
      const target = this.effects.applicationIfInitialized?.current;

      if (this.readGaps.delete(gap) && !this.readGaps.size && target?.active) {
        setConnectionActivationGap(target, false);
      }
    };
  }

  captureReadContinuity(session: EffectSession): IConnectionReadFence {
    return captureSessionReadFence(session);
  }

  get data(): Map<IConnectionInfoParams, Connection> {
    return new Map(this.entries);
  }

  get entries(): [IConnectionInfoParams, Connection][] {
    this.rowChanges.reportObserved();
    return this.currentWork()?.rows.entries ?? [];
  }

  get keys(): IConnectionInfoParams[] {
    return this.entries.map(([key]) => key);
  }

  get values(): Connection[] {
    return this.entries.map(([, value]) => value);
  }

  get(key: IConnectionInfoParams | ResourceKeyAlias<IConnectionInfoParams, any>): Connection | undefined;
  get(key: ResourceKeyList<IConnectionInfoParams> | ResourceKeyListAlias<IConnectionInfoParams, any>): Array<Connection | undefined>;
  get(key: ResourceKey<IConnectionInfoParams>): Array<Connection | undefined> | Connection | undefined;
  get(key: ResourceKey<IConnectionInfoParams>): Array<Connection | undefined> | Connection | undefined {
    return ResourceKeyUtils.map(this.aliases.transformToKey(key), target => this.dataGet(target));
  }

  has(key: ResourceKey<IConnectionInfoParams>): boolean {
    if (isResourceAlias(key) && !this.isLoaded(key)) {
      return false;
    }

    return ResourceKeyUtils.every(this.aliases.transformToKey(key), target => this.dataGet(target) !== undefined);
  }

  subscribeConnectionAppearance(session: EffectSession, key: IConnectionInfoParams, listener: () => void): () => void {
    const row = connectionRowSnapshot(connectionRowIdentity(key));

    return session.registry.subscribe(row, value => {
      if (value && this.currentWork()?.session === session) {
        listener();
      }
    });
  }

  subscribeConnectionRow(session: EffectSession, key: IConnectionInfoParams, listener: () => void): () => void {
    const isCurrent = () => session.active && this.effects.applicationIfInitialized?.current === session;

    if (!isCurrent()) {
      return () => {};
    }

    return session.registry.subscribe(connectionRowSnapshot(connectionRowIdentity(key)), () => {
      if (isCurrent()) {
        listener();
      }
    });
  }

  /** Observes exact row presence, not connection status or list membership. */
  subscribeConnectionPresence(session: EffectSession, key: IConnectionInfoParams, listener: (present: boolean) => void): () => void {
    const isCurrent = () => session.active && this.effects.applicationIfInitialized?.current === session;

    if (!isCurrent()) {
      return () => {};
    }

    const { registry } = session;
    const row = connectionRowSnapshot(connectionRowIdentity(key));
    let present = registry.get(row) !== undefined;
    let active = true;

    const unsubscribe = registry.subscribe(row, value => {
      const next = value !== undefined;

      if (!active || !isCurrent() || next === present) {
        return;
      }

      present = next;

      try {
        listener(next);
      } catch (error) {
        console.error(error);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }

  load(key: IConnectionInfoParams | ResourceKeyAlias<IConnectionInfoParams, any>, includes?: ConnectionReadIncludes): Promise<Connection>;
  load(
    key?: ResourceKeyList<IConnectionInfoParams> | ResourceKeyListAlias<IConnectionInfoParams, any> | void,
    includes?: ConnectionReadIncludes,
  ): Promise<Connection[]>;
  load(key: ResourceKey<IConnectionInfoParams>, includes?: ConnectionReadIncludes): Promise<Connection | Connection[]>;
  load(key?: ResourceKey<IConnectionInfoParams> | void, includes?: ConnectionReadIncludes): Promise<Connection | Connection[]> {
    const target = key ?? CachedMapAllKey;
    return this.withConnectionRowRead(target, false, includes, undefined, () => this.get(target) as Connection | Connection[]);
  }

  refresh(key: IConnectionInfoParams | ResourceKeyAlias<IConnectionInfoParams, any>, includes?: ConnectionReadIncludes): Promise<Connection>;
  refresh(
    key?: ResourceKeyList<IConnectionInfoParams> | ResourceKeyListAlias<IConnectionInfoParams, any> | void,
    includes?: ConnectionReadIncludes,
  ): Promise<Connection[]>;
  refresh(key: ResourceKey<IConnectionInfoParams>, includes?: ConnectionReadIncludes): Promise<Connection | Connection[]>;
  refresh(key?: ResourceKey<IConnectionInfoParams> | void, includes?: ConnectionReadIncludes): Promise<Connection | Connection[]> {
    const target = key ?? CachedMapAllKey;
    return this.withConnectionRowRead(target, true, includes, undefined, () => this.get(target) as Connection | Connection[]);
  }

  private listedKeys(projects?: ReadonlySet<string>): IConnectionInfoParams[] {
    this.rowChanges.reportObserved();
    return this.currentWork()?.rows.listedKeys(projects) ?? [];
  }

  getKeyRef(key: IConnectionInfoParams): IConnectionInfoParams {
    return this.currentWork()?.rows.find(key)?.key ?? Object.freeze({ projectId: key.projectId, connectionId: key.connectionId });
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
    return this.statusKeys(key, true).some(id => this.readStatus(id)?.connecting === true);
  }

  connectionLoader(readKey: () => ResourceKey<IConnectionInfoParams> | null, lazy = false): ILoadableState {
    const readException = () => {
      const key = readKey();
      return key === null ? null : this.getException(key);
    };

    return {
      lazy,
      get exception() {
        return readException();
      },
      isLoading: () => {
        const key = readKey();
        return key !== null && this.isLoading(key);
      },
      isLoaded: () => {
        const key = readKey();
        return key === null || this.isLoaded(key);
      },
      isError() {
        return !!getFirstException(this.exception);
      },
      isOutdated: () => {
        const key = readKey();
        return key !== null && this.isOutdated(key);
      },
      load: async () => {
        const key = readKey();

        if (key !== null) {
          await this.load(key);
        }
      },
      reload: async () => {
        const key = readKey();

        if (key !== null) {
          await this.refresh(key);
        }
      },
    };
  }

  isLoading(key?: ResourceKey<IConnectionInfoParams>): boolean {
    return this.statusKeys(key, true).some(id => this.readStatus(id)?.loading === true);
  }

  isLoadable(key: ResourceKey<IConnectionInfoParams> = CachedMapAllKey, includes?: ConnectionReadIncludes): boolean {
    this.statusChanges.reportObserved();
    return (
      !this.readGaps.size &&
      !this.sessionEvents.isTransportInterrupted &&
      !this.isReadAwaitingConsent(key) &&
      !getFirstException(this.getException(key)) &&
      (!this.isLoaded(key, includes) || this.isOutdated(key, includes))
    );
  }

  isLoaded(key?: ResourceKey<IConnectionInfoParams>, includes?: ConnectionReadIncludes): boolean {
    const scope = this.listScope(key);

    if (!scope) {
      return this.statusKeys(key, true).every(id => {
        const status = this.readStatus(id);
        return status?.loaded === true && (!includes || includes.every(include => status.includes.includes(include)));
      });
    }

    this.listChanges.reportObserved();

    return this.currentWork()?.coverage.get(scope) !== undefined;
  }

  isOutdated(key?: ResourceKey<IConnectionInfoParams>, includes?: ConnectionReadIncludes): boolean {
    this.statusChanges.reportObserved();

    if (this.readGaps.size || this.sessionEvents.isTransportInterrupted || (key && this.isReadAwaitingConsent(key))) {
      return true;
    }

    const scope = this.listScope(key);

    if (!scope) {
      return this.statusKeys(key, true).some(id => {
        const status = this.readStatus(id);

        if (status?.exception) {
          return false;
        }

        return (
          !status?.loaded ||
          status.outdated ||
          !!includes?.some(include => !status.includes.includes(include) || status.outdatedIncludes.includes(include))
        );
      });
    }

    this.listChanges.reportObserved();

    return !getFirstException(this.getException(key ?? CachedMapAllKey)) && this.currentWork()?.coverage.get(scope)?.fresh !== true;
  }

  getException(key: ResourceKeyFlat<IConnectionInfoParams>): Error | null;
  getException(key: ResourceKeyList<IConnectionInfoParams>): Error[] | null;
  getException(key: ResourceKey<IConnectionInfoParams>): Error[] | Error | null;
  getException(key?: ResourceKey<IConnectionInfoParams>): Error[] | Error | null {
    if (isResourceKeyList(key)) {
      return this.statusKeys(key).flatMap(id => this.readStatus(id)?.exception ?? []);
    }

    return this.readStatus(this.statusId(key ?? CachedMapAllKey))?.exception ?? null;
  }

  private markLoaded(key: ResourceKey<IConnectionInfoParams>, includes?: ConnectionReadIncludes): void {
    const selected: readonly string[] | undefined = includes;
    this.updateStatuses(
      key,
      status => ({
        ...status,
        loaded: true,
        includes: selected ? [...new Set([...status.includes, ...selected])] : status.includes,
        outdatedIncludes: selected ? status.outdatedIncludes.filter(include => !selected.includes(include)) : status.outdatedIncludes,
      }),
      true,
    );
  }

  private markUpdated(key?: ResourceKey<IConnectionInfoParams>): void {
    this.updateStatuses(key, status => ({ ...status, outdated: false, needsExactRead: false }), true);
  }

  private cleanError(key?: ResourceKey<IConnectionInfoParams>): void {
    this.updateStatuses(key, status => (status.exception ? { ...status, exception: null } : status));
  }

  private statusId(key: ResourceKeyFlat<IConnectionInfoParams>): string {
    if (!isResourceAlias(key)) {
      return connectionRowIdentity(key);
    }

    const scope = this.listScope(key);

    return scope ? connectionListStatusId(scope) : this.aliases.transformToAlias(key).toString();
  }

  private statusKeys(key: ResourceKey<IConnectionInfoParams> = CachedMapAllKey, includeMembers = false): string[] {
    if (isResourceKeyList(key)) {
      return key.map(target => this.statusId(target));
    }

    const id = this.statusId(key);

    return includeMembers && isResourceAlias(key)
      ? [id, ...ResourceKeyUtils.toArray(this.aliases.transformToKey(key)).map(target => this.statusId(target))]
      : [id];
  }

  private readStatus(id: string) {
    this.statusChanges.reportObserved();
    return this.currentWork()?.statuses.get(id);
  }

  private updateStatuses(
    key: ResourceKey<IConnectionInfoParams> | undefined,
    change: Parameters<ConnectionReadStatuses['update']>[1],
    includeMembers = false,
  ): void {
    const work = this.currentWork();

    if (work) {
      work.statuses.update(this.statusKeys(key, includeMembers), change);
      this.statusChanges.reportChanged();
    }
  }

  fenceConnectionRowReads(sessionIncarnation: string, key?: IConnectionInfoParams): void {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active || session.incarnation !== sessionIncarnation) {
      return;
    }

    for (const receipt of session.registry.get(connectionWork(session)).receipts) {
      if (receipt.kind === 'read') {
        receipt.invalidate(key, 'row');
      }
    }
  }

  invalidateConnectionState(event: IWsDataSourceConnectEvent | IWsDataSourceDisconnectEvent): void {
    const key: IConnectionInfoParams = { projectId: event.projectId, connectionId: event.connectionId };
    const connected = event.id === ServerEventId.CbDatasourceConnected;

    if (this.isConnected(key) !== connected && !this.isConnecting(key)) {
      this.markOutdated(key);
    }
  }

  invalidateWorkspaceConnections(): void {
    this.markOutdated(CachedMapAllKey);
  }

  markOutdated(key?: ResourceKey<IConnectionInfoParams>): void {
    const session = this.currentWork()?.session;

    if (!session) {
      return;
    }

    const target = key ?? CachedMapAllKey;
    const scope = this.listScope(target);
    invalidateConnectionInventory(session, scope ?? { kind: 'exact', keys: ResourceKeyUtils.toArray(this.aliases.transformToKey(target)) });
  }

  private listScope(key?: ResourceKey<IConnectionInfoParams>): ConnectionListScope | undefined {
    if (key === undefined || this.aliases.isAlias(key, CachedMapAllKey)) {
      return { kind: 'all' };
    }

    if (this.aliases.isAlias(key, ConnectionInfoActiveProjectKey)) {
      return { kind: 'active', projectIds: this.activeProjectIds() };
    }

    const projects = this.aliases.isAlias(key, ConnectionInfoProjectKey);

    return projects ? { kind: 'projects', projectIds: projects.options.projectIds } : undefined;
  }

  isConnected(key: IConnectionInfoParams): boolean;
  isConnected(key: ResourceKeyList<IConnectionInfoParams>): boolean;
  isConnected(key: ResourceKey<IConnectionInfoParams>): boolean;
  isConnected(key: ResourceKey<IConnectionInfoParams>): boolean {
    key = ResourceKeyUtils.toList(this.aliases.transformToKey(key));
    return this.get(key).every(connection => connection?.connected ?? false);
  }

  private async withDatasourceEvent(
    event: IConnectionInfoEvent,
    keys: ResourceKeyList<IConnectionInfoParams>,
    active: () => boolean,
    kind: 'created' | 'consent',
    apply: (session: EffectSession, receipts: IDatasourceEventReceipt[]) => Promise<void>,
  ): Promise<void> {
    const session = this.connectionInfoEventHandler.receivingSession(event, () => this.effects.applicationIfInitialized?.current);

    if (!active() || !session?.active || this.effects.applicationIfInitialized?.current !== session || keys.length === 0) {
      return;
    }

    const compatibilityCurrent = this.captureDatasourceCompatibility();
    const current = () => active() && session.active && this.effects.applicationIfInitialized?.current === session && compatibilityCurrent();
    this.fenceDatasourceDeliveries(keys, current);

    if (!current()) {
      return;
    }

    const receipts = keys.map(key => ({
      key,
      ...captureDatasourceReceipt(session, kind, changed => isConnectionInfoParamEqual(key, changed), active),
    }));

    try {
      await apply(session, receipts);
    } catch (error) {
      if (receipts.some(receipt => receipt.current()) && !(error instanceof ConnectionReadSuperseded) && !isConnectionReadBlocked(error)) {
        throw error;
      }
    } finally {
      for (const receipt of receipts) {
        receipt.release();
      }
    }
  }

  private datasourceKeys(event: IConnectionInfoEvent): ResourceKeyList<IConnectionInfoParams> {
    return resourceKeyList([...new Set(event.dataSourceIds)].map(connectionId => ({ projectId: event.projectId, connectionId })));
  }

  captureDatasourceCompatibility(): () => boolean {
    const clear = this.clearRevision;
    return () => this.clearRevision === clear;
  }

  fenceMissedDatasourceDelivery(session: EffectSession, event: IConnectionInfoEvent): void {
    const compatibilityCurrent = this.captureDatasourceCompatibility();
    this.fenceDatasourceDeliveries(
      this.datasourceKeys(event),
      () => session.active && session === this.effects.applicationIfInitialized?.current && compatibilityCurrent(),
    );
  }

  private fenceDatasourceDeliveries(keys: ResourceKeyList<IConnectionInfoParams>, current: () => boolean): void {
    runInAction(() =>
      Atom.batch(() => {
        for (const key of keys) {
          if (!current()) {
            break;
          }

          this.supersedeDatasourceReceipts(key);
        }
      }),
    );
  }

  private awaitDatasourceReads(session: EffectSession): Promise<void> {
    if (this.captureReadContinuity(session).current()) {
      return Promise.resolve();
    }

    return Effect.runPromise(
      session.run(
        Effect.callback<void>(resume => {
          const check = () => {
            if (this.captureReadContinuity(session).current()) {
              release();
              resume(Effect.void);
            }
          };

          const release = session.registry.subscribe(connectionReadContinuity, check);
          check();

          return Effect.sync(release);
        }),
      ),
    );
  }

  private supersedeDatasourceReceipts(key: IConnectionInfoParams, skip?: DatasourceReceiptKind): void {
    const session = this.currentWork()?.session;

    if (!session) {
      return;
    }

    supersedeConnectionDeliveries(session, key, skip);
  }

  private confirmDatasourceEvent(session: EffectSession, receipts: IDatasourceEventReceipt[]): Promise<boolean> {
    const candidates = receipts.filter(receipt => receipt.current());
    const names = candidates.map(({ key }) => this.get(key)?.name).join('\n');

    return confirmConnectionSynchronization(
      session,
      candidates.map(receipt => receipt.key),
      names,
      () => candidates.some(receipt => receipt.current()),
    );
  }

  isReadAwaitingConsent(key: ResourceKey<IConnectionInfoParams>): boolean {
    return !this.listScope(key) && this.statusKeys(key, true).some(id => this.readStatus(id)?.awaitingConsent === true);
  }

  private assertReadAdmitted(key: ResourceKey<IConnectionInfoParams>, fence: ReturnType<ConnectionInfoResource['captureReadContinuity']>): void {
    fence.enter();

    if (this.isReadAwaitingConsent(key)) {
      throw new ConnectionReadAwaitingConsent();
    }
  }

  private async updateFromEvent(receipts: IDatasourceEventReceipt[], session: EffectSession): Promise<void> {
    if (!receipts.length) {
      return;
    }

    await this.awaitDatasourceReads(session);

    for (const { key, current } of receipts) {
      if (!current()) {
        continue;
      }

      const currentConnection = this.get(key);
      const previousPath = currentConnection?.nodePath;
      const previousParent =
        currentConnection &&
        ((previousPath && this.navTreeResource.getNode(previousPath)?.parentId) ||
          getConnectionParentId(currentConnection.projectId, currentConnection.folder));

      try {
        if (!(await this.loadData(key, true, undefined, { session, current }))) {
          continue;
        }
      } catch (error) {
        if (!(error instanceof ConnectionReadSuperseded) && !isConnectionReadBlocked(error)) {
          throw error;
        }

        continue;
      }

      if (!current()) {
        continue;
      }

      const newConnection = this.get(key);
      const nextParent = newConnection && getConnectionParentId(newConnection.projectId, newConnection.folder);

      if (previousPath !== newConnection?.nodePath || previousParent !== nextParent) {
        this.navTreeResource.markOutdated(resourceKeyList([...new Set([previousParent, nextParent].filter(parent => typeof parent === 'string'))]));
      }
    }
  }

  getConnectionIdForNodeId(projectId: string, nodeId: string): IConnectionInfoParams | undefined {
    if (!NodeManagerUtils.isDatabaseObject(nodeId)) {
      return;
    }

    const node = this.navTreeResource.getNode(nodeId);

    if (!node || !node.objectId) {
      return;
    }

    return createConnectionParam(projectId, node.objectId);
  }

  getConnectionForNode(nodeId: string): Connection | undefined {
    this.rowChanges.reportObserved();
    const session = this.currentWork()?.session;

    return session?.registry.get(connectionForNodeSnapshot(connectionNodeIdentity(this.navTreeResource.getNode(nodeId))));
  }

  createFromNode(projectId: string, nodeId: string, nodeName: string): Promise<Connection> {
    return Effect.runPromise(createConnectionFromNode(this.captureConnectionSession(), projectId, nodeId, nodeName));
  }

  add(connection: Connection, isNew = false): Promise<Connection> {
    return Effect.runPromise(acceptCreatedConnection(this.captureConnectionSession(), connection, isNew));
  }

  private async notifyConnectionCreated(connection: Connection, receipt: Pick<IDatasourceEventReceipt, 'current' | 'track'>): Promise<void> {
    const session = this.currentWork()?.session;

    if (session && receipt.current()) {
      invalidateProjectConnections(session, [connection.projectId]);
    }

    const context = new ExecutionContext(connection);
    context.addContextCreators([[connectionCreateReceipt, () => receipt]]);
    await this.onConnectionCreate.execute(connection, context);
  }

  init(config: ConnectionInitConfig): Promise<Connection> {
    return Effect.runPromise(initializeDatabaseConnection(this.captureConnectionSession(), toJS(config)));
  }

  close(key: IConnectionInfoParams): Promise<Connection> {
    return Effect.runPromise(closeDatabaseConnection(this.captureConnectionSession(), key));
  }

  private assertConnectionSession(session: EffectSession | undefined): asserts session is EffectSession {
    if (!session?.active) {
      throw new Error('The connection session is no longer active');
    }
  }

  private captureConnectionSession(): EffectSession {
    const session = this.effects.applicationIfInitialized?.current;
    this.assertConnectionSession(session);

    return session;
  }

  private currentWork(): ConnectionWorkGeneration | undefined {
    const work = this.work;
    return work?.session.active && work.session === this.effects.applicationIfInitialized?.current ? work : undefined;
  }

  private connectionWork(session: EffectSession): ConnectionWorkGeneration {
    const current = this.currentWork();

    if (current?.session === session) {
      return current;
    }

    this.assertConnectionSession(session);
    const work: ConnectionWorkGeneration = {
      session,
      ...session.registry.get(connectionWork(session)),
    };

    this.work = work;

    return work;
  }

  private cancelSynchronizationRequests(work: ConnectionWorkGeneration | undefined): void {
    for (const id of work?.synchronizationRequests ?? []) {
      this.dataSynchronizationService.resolve(id, false);
    }

    work?.synchronizationRequests.clear();
  }

  private startDriverRemovalObserver(session: EffectSession): void {
    const observe = observeRemovedDrivers(session, removed => {
      if (this.currentWork()?.session === session) {
        try {
          const hidden = this.values.filter(connection => removed.has(connection.driverId));
          this.delete(resourceKeyList(hidden.map(connection => createConnectionParam(connection))));
        } catch (cause) {
          this.logger.error(`Driver removal notification failed: ${String(cause)}`);
        }
      }
    });

    void Effect.runPromiseExit(session.run(Effect.scoped(observe)));
  }

  cleanNewFlags(): void {
    runInAction(() => {
      const work = this.currentWork();

      if (!work) {
        return;
      }

      for (const [key, connection] of work.rows.entries) {
        if (isNewConnection(connection)) {
          const updated = { ...connection, [NEW_CONNECTION_SYMBOL]: false };
          work.rows.set(key, updated);
        }
      }

      this.rowChanges.reportChanged();
    });
  }

  getName(): string {
    return this.constructor.name;
  }

  isKeyEqual(param: IConnectionInfoParams, second: IConnectionInfoParams): boolean {
    return isConnectionInfoParamEqual(param, second);
  }

  isEqual(left: ResourceKey<IConnectionInfoParams>, right: ResourceKey<IConnectionInfoParams>): boolean {
    if (left === right) {
      return true;
    }

    if (isResourceAlias(left) && isResourceAlias(right)) {
      return this.aliases.transformToAlias(left).isEqual(this.aliases.transformToAlias(right));
    }

    return !isResourceAlias(left) && !isResourceAlias(right) && ResourceKeyUtils.isEqual(left, right, isConnectionInfoParamEqual);
  }

  isIntersect(left: ResourceKey<IConnectionInfoParams>, right: ResourceKey<IConnectionInfoParams>): boolean {
    if (left === right || (isResourceAlias(left) && isResourceAlias(right))) {
      return this.isEqual(left, right);
    }

    return ResourceKeyUtils.isIntersect(this.aliases.transformToKey(left), this.aliases.transformToKey(right), isConnectionInfoParamEqual);
  }

  private activeProjectIds(): string[] {
    this.listChanges.reportObserved();
    const session = this.currentWork()?.session;

    return session ? [...new Set(session.registry.get(activeProjectMembership).map(project => project.id))].sort() : [];
  }

  private loadData(
    key: ResourceKey<IConnectionInfoParams>,
    refresh: boolean,
    includes?: ConnectionReadIncludes,
    event?: { readonly session: EffectSession; readonly current: () => boolean; readonly forceRead?: true },
  ): Promise<boolean> {
    return this.withConnectionRowRead(key, refresh, includes, event, loaded => loaded);
  }

  private async withConnectionRowRead<A>(
    key: ResourceKey<IConnectionInfoParams>,
    refresh: boolean,
    includes: ConnectionReadIncludes | undefined,
    event: { readonly session: EffectSession; readonly current: () => boolean; readonly forceRead?: true } | undefined,
    accept: (loaded: boolean) => A,
  ): Promise<A> {
    const session = event?.session ?? this.captureConnectionSession();
    const normalized = isResourceAlias(key) ? this.aliases.transformToAlias(key) : key;
    const request = this.listScope(normalized) ?? { kind: 'exact' as const, keys: ResourceKeyUtils.toArray(this.aliases.transformToKey(normalized)) };
    const epoch = session.registry.get(connectionReadEpoch);
    const fence = this.captureReadContinuity(session);
    const loaded = await Effect.runPromise(readConnectionInventory(session, request, refresh, includes, event));
    fence.enter();

    if (session.registry.get(connectionReadEpoch) !== epoch || event?.current() === false) {
      throw new ConnectionReadSuperseded('The connection read was superseded before delivery');
    }

    if (!event) {
      this.assertReadAdmitted(key, fence);
    }

    return accept(loaded);
  }

  private inventoryInputs(session: EffectSession): IConnectionInventoryInputs {
    this.connectionWork(session);
    const keyOf = (request: ConnectionRequest): ResourceKey<IConnectionInfoParams> => {
      switch (request.kind) {
        case 'all':
          return CachedMapAllKey;
        case 'active':
          return ConnectionInfoActiveProjectKey;
        case 'projects':
          return ConnectionInfoProjectKey(...request.projectIds);
        case 'exact':
          return request.keys.length === 1 ? request.keys[0]! : resourceKeyList([...request.keys]);
      }
    };

    return {
      transport: this.sessionEvents,
      activationGap: this.readGaps.size > 0,
      changed: () => this.statusChanges.reportChanged(),
      synchronization: this.dataSynchronizationService,
      listsChanged: () => this.listChanges.reportChanged(),
      beforeRemoval: key => this.onItemDelete.execute(key),
      removalPublished: key =>
        runInAction(() => {
          this.rowChanges.reportChanged();
          this.statusChanges.reportChanged();
          this.listChanges.reportChanged();
          this.onDataOutdated.execute(resourceKeyList([key]));
        }),
      beforeCreation: (key, exists) => this.supersedeDatasourceReceipts(key, exists ? 'created' : undefined),
      creationPublished: (key, closed, current) =>
        runInAction(() => {
          this.rowChanges.reportChanged();
          this.statusChanges.reportChanged();

          if (closed && current()) {
            this.onConnectionClose.execute(key);
          }

          if (current()) {
            this.onItemUpdate.execute(key);
          }
        }),
      notifyCreated: (connection, receipt) => this.notifyConnectionCreated(connection, receipt),
      commandPublished: (key, closed, current) =>
        runInAction(() => {
          this.rowChanges.reportChanged();
          this.statusChanges.reportChanged();

          if (closed && current()) {
            this.onConnectionClose.execute(key);
          }

          if (current()) {
            this.onItemUpdate.execute(key);
          }

          if (current()) {
            this.onDataOutdated.execute(key);
          }

          if (current()) {
            this.onDataUpdate.execute(key);
          }
        }),
      failed: (request, exception) => this.onDataError.execute({ param: keyOf(request), exception }),
      outdated: keys =>
        runInAction(() => {
          this.statusChanges.reportChanged();
          this.listChanges.reportChanged();
          this.onDataOutdated.execute(resourceKeyList([...keys]));
        }),
      published: (request, accepted, closed, current) =>
        runInAction(() => {
          this.rowChanges.reportChanged();
          this.listChanges.reportChanged();
          this.statusChanges.reportChanged();

          for (const target of closed) {
            if (!current()) {
              return;
            }

            this.onConnectionClose.execute(target);
          }

          if (current() && accepted.length) {
            this.onItemUpdate.execute(resourceKeyList(accepted));
          }

          if (current()) {
            this.sessionUpdate = false;
            this.onDataUpdate.execute(keyOf(request));
          }
        }),
    };
  }

  private async receiveUnboundObjectSettings(data: IObjectSettingsEvent, active: () => boolean): Promise<void> {
    const missed = this.onConnectionActivationGap;
    const session = this.effects.applicationIfInitialized?.current;

    if (!missed) {
      return this.syncConnectionSettings(data, active, session);
    }

    if (!active() || data.smObjectType !== WsObjectSettingsType.Datasource || !data.projectId) {
      return;
    }

    const key = createConnectionParam(data.projectId, data.objectId);
    const admission = session?.active && this.isConnected(key) ? captureConnectionAdmission(session, key) : undefined;
    const name = admission ? (this.get(key)?.name ?? '') : '';
    const compatibilityCurrent = this.captureDatasourceCompatibility();
    const current = () =>
      active() &&
      this.onConnectionActivationGap === missed &&
      this.effects.applicationIfInitialized?.current === session &&
      compatibilityCurrent() &&
      admission?.current() === true;

    missed();

    if (admission && current()) {
      await confirmConnectionSynchronization(admission.session, [key], name, current);
    }
  }

  captureObjectSettingsSync(): (data: IObjectSettingsEvent, active: () => boolean) => Promise<void> {
    const session = this.effects.applicationIfInitialized?.current;

    return (data, active) =>
      this.syncConnectionSettings(data, active, session, key => {
        if (session) {
          this.fenceConnectionRowReads(session.incarnation, key);
        }

        this.markOutdated(key);
      });
  }

  private async syncConnectionSettings(
    data: IObjectSettingsEvent,
    active: () => boolean,
    session: EffectSession | undefined,
    invalidate = (key: IConnectionInfoParams) => this.markOutdated(key),
  ): Promise<void> {
    const receiving = () => active() && session?.active === true && session === this.effects.applicationIfInitialized?.current;

    if (!session || !receiving() || data.smObjectType !== WsObjectSettingsType.Datasource || !data.projectId) {
      return;
    }

    const key = createConnectionParam(data.projectId, data.objectId);

    const admission = captureConnectionAdmission(session, key);
    const current = () => receiving() && admission.current();

    try {
      if (this.isConnected(key)) {
        const connection = this.get(key);
        const state = await confirmConnectionSynchronization(session, [key], connection?.name ?? '', current);

        if (!state || !current()) {
          return;
        }
      }

      if (!current()) {
        return;
      }

      invalidate(key);

      if (!current()) {
        return;
      }

      const fence = this.captureReadContinuity(session);
      await this.loadData(key, false, undefined, { session, current });
      this.assertReadAdmitted(key, fence);
      const connection = this.get(key);

      if (current() && connection?.nodePath && connection.connected) {
        await this.navTreeResource.refreshNode(connection.nodePath);
      }
    } catch (error) {
      if (current() && !isConnectionReadBlocked(error)) {
        throw error;
      }
    }
  }

  private dataSet(key: IConnectionInfoParams, value: Connection, visibility?: 'listed'): void {
    const work = this.connectionWork(this.captureConnectionSession());
    const oldConnection = work.rows.find(key)?.value;
    work.rows.set(key, { ...oldConnection, ...value }, visibility);
    this.rowChanges.reportChanged();
  }

  set(key: ResourceKey<IConnectionInfoParams>, value: Connection | Connection[]): void {
    this.publishRows(key, value);
  }

  private publishRows(
    key: ResourceKey<IConnectionInfoParams>,
    value: Connection | Connection[],
    visibility?: 'listed',
    current = () => true,
    settles?: (key: IConnectionInfoParams) => boolean,
  ): void {
    runInAction(() => {
      const resolved = this.aliases.transformToKey(key);
      const close: IConnectionInfoParams[] = [];
      const accept = (key: IConnectionInfoParams, next: Connection) => {
        if (!current()) {
          return;
        }

        if (this.dataGet(key)?.connected && !next.connected) {
          close.push(key);
        }

        this.dataSet(key, next, visibility);
      };

      if (isResourceKeyList(resolved)) {
        if (!resolved.length || !Array.isArray(value) || resolved.length !== value.length) {
          return;
        }

        for (const [index, target] of resolved.entries()) {
          accept(target, value[index]!);
        }
      } else if (!Array.isArray(value)) {
        accept(resolved, value);
      } else {
        return;
      }

      if (!current()) {
        return;
      }

      const settled = settles ? resourceKeyList(ResourceKeyUtils.toArray(resolved).filter(settles)) : resolved;
      this.markUpdated(settled);
      this.markLoaded(settled);
      this.cleanError(settled);
      const work = this.currentWork();

      for (const target of close) {
        if (!current() || this.currentWork() !== work) {
          return;
        }

        this.onConnectionClose.execute(target);
      }

      if (current() && this.currentWork() === work) {
        this.onItemUpdate.execute(resolved);
      }
    });
  }

  delete(key: ResourceKey<IConnectionInfoParams>): void {
    this.deleteRows(key);
  }

  private deleteRows(
    key: ResourceKey<IConnectionInfoParams>,
    current?: (target: IConnectionInfoParams) => boolean,
    skip?: DatasourceReceiptKind,
  ): void {
    runInAction(() => {
      const resolved = this.aliases.transformToKey(key);

      if (isResourceKeyList(resolved) && !resolved.length) {
        return;
      }

      const session = this.effects.applicationIfInitialized?.current;
      const clear = this.clearRevision;
      this.onItemDelete.execute(resolved);

      if ((session && !session.active) || session !== this.effects.applicationIfInitialized?.current || clear !== this.clearRevision) {
        return;
      }

      const targets = ResourceKeyUtils.toArray(resolved).filter(target => !current || current(target));

      for (const target of targets) {
        this.supersedeDatasourceReceipts(target, skip);
        this.dataDelete(target);
      }

      const statuses = current ? targets.map(target => this.statusId(target)) : [...this.statusKeys(key), ...this.statusKeys(resolved)];
      this.currentWork()?.statuses.remove(statuses);

      if (session) {
        invalidateProjectConnections(
          session,
          targets.map(key => key.projectId),
        );
      }

      this.statusChanges.reportChanged();
    });
  }

  private dataGet(key: IConnectionInfoParams): Connection | undefined {
    this.rowChanges.reportObserved();
    return this.currentWork()?.rows.find(key)?.value;
  }

  private dataDelete(key: IConnectionInfoParams): void {
    this.currentWork()?.rows.remove(key);
    this.rowChanges.reportChanged();
  }

  clear(): void {
    runInAction(() => {
      this.resetDataToDefault();
      this.onDataUpdate.execute(this.aliases.transformToAlias(CachedResourceParamKey));
      this.rowChanges.reportChanged();
      this.listChanges.reportChanged();
      this.statusChanges.reportChanged();
      this.onClear.execute();
    });
  }

  private resetDataToDefault(): void {
    this.clearRevision++;
    const work = this.currentWork();
    this.cancelSynchronizationRequests(work);
    work?.coverage.clear();
    work?.rows.clear();

    if (work) {
      work.statuses.clear();
    } else {
      const session = this.effects.applicationIfInitialized?.current;

      if (session?.active) {
        session.registry.update(connectionReadEpoch, epoch => epoch + 1);
      }
    }

    this.work = undefined;

    if (work?.session.active) {
      this.connectionWork(work.session);
    }
  }

  protected validateKey(key: IConnectionInfoParams): boolean {
    const parse = CONNECTION_INFO_PARAM_SCHEMA.safeParse(toJS(key));

    if (!parse.success) {
      this.logger.warn(`Invalid resource key ${(schemaValidationError(parse.error).toString(), { prefix: null })}`);
    }

    return parse.success;
  }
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
