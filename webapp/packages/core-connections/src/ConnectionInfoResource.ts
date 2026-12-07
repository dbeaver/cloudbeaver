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
import { ProjectInfoResource, ProjectsService } from '@cloudbeaver/core-projects';
import {
  CachedMapAllKey,
  CachedResourceListEmptyKey,
  CachedResourceParamKey,
  type CachedResourceIncludeArgs,
  type IDataError,
  isResourceAlias,
  isResourceKeyList,
  ResourceError,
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
  SessionDataResource,
  SessionEventSource,
  WorkspaceConfigEventHandler,
} from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import {
  type AdminConnectionGrantInfo,
  type AdminConnectionSearchInfo,
  type AdminSubjectType,
  type ConnectionConfigInput,
  type GetUserConnectionsQueryVariables,
  type InitConnectionMutationVariables,
  type IObjectPropertyInfo,
  type TestConnectionMutation,
  WsObjectSettingsType,
} from '@cloudbeaver/core-sdk';
import { type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { getFirstException, schemaValidationError } from '@cloudbeaver/core-utils';

import { CONNECTION_INFO_PARAM_SCHEMA, type IConnectionInfoParams } from './CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfoEventHandler, type IConnectionInfoEvent } from './ConnectionInfoEventHandler.js';
import { ConnectionStateEventHandler, type IWsDataSourceConnectEvent, type IWsDataSourceDisconnectEvent } from './ConnectionStateEventHandler.js';
import type { DatabaseConnection } from './DatabaseConnection.js';
import { readConnectionInfo, toCompatibleConnection } from './Effect/compatibility/readConnectionInfo.js';
import { ConnectionReadDemand } from './Effect/compatibility/ConnectionReadDemand.js';
import { ConnectionAdmission } from './Effect/compatibility/ConnectionAdmission.js';
import { type ConnectionInfoCustomOptions, readConnectionCustomOptions } from './Effect/compatibility/readConnectionCustomOptions.js';
import { Effect, Exit, Scope } from 'effect';
import { Atom } from 'effect/reactivity';
import { readEffectiveDriverProperties } from './Effect/compatibility/readEffectiveDriverProperties.js';
import { readStoredConnectionProperties } from './Effect/compatibility/readStoredConnectionProperties.js';
import {
  readConnectionConfiguration,
  runConnectionCommand,
  runConnectionConfiguration,
  runConnectionRead,
} from './Effect/compatibility/runConnectionCommand.js';
import { type ConnectionNetworkHandler, connectionNetworkHandlers } from './Effect/state/connectionNetworkHandlersQuery.js';
import { ConnectionListCoverage, type ConnectionListScope } from './Effect/state/ConnectionListCoverage.js';
import {
  captureConnectionReadFence,
  ConnectionReadAwaitingConsent,
  connectionReadContinuity,
  type IConnectionReadFence,
  isConnectionReadBlocked,
} from './Effect/state/ConnectionReadContinuity.js';
import { connectionReadEpoch, ConnectionReadStatuses } from './Effect/state/ConnectionReadStatuses.js';
import { connectionRowIdentity, connectionRowSnapshot, ConnectionRows } from './Effect/state/ConnectionRows.js';
import { ConnectionWorkLane } from './Effect/state/ConnectionWorkLane.js';
import { observeRemovedDrivers } from './Effect/state/observeRemovedDrivers.js';
import { getConnectionParentId } from './NavTree/getConnectionParentId.js';

export { ConnectionReadAwaitingConsent, ConnectionReadInterrupted } from './Effect/state/ConnectionReadContinuity.js';

export type Connection = DatabaseConnection;
export const connectionCreateReceipt: ISyncContextLoader<Pick<IDatasourceEventReceipt, 'current' | 'track'> | undefined, Connection> = () =>
  undefined;

export type ConnectionInitConfig = InitConnectionMutationVariables;
export type ConnectionInfoIncludes = Omit<GetUserConnectionsQueryVariables, 'id'>;

export const NEW_CONNECTION_SYMBOL = Symbol('new-connection');

export type NewConnection = Connection & { [NEW_CONNECTION_SYMBOL]: boolean; timestamp: number };

export const ConnectionInfoProjectKey = resourceKeyListAliasFactory('@connection-info/projects', (...projectIds: string[]) => ({
  projectIds: [...new Set(projectIds)].sort(),
}));

export const ConnectionInfoActiveProjectKey = resourceKeyListAlias('@connection-info/projects-active');

interface IConnectionAdmission {
  readonly invalidate: (removed?: IConnectionInfoParams) => void;
}

interface IDatasourceEventReceipt {
  readonly key: IConnectionInfoParams;
  readonly current: () => boolean;
  readonly release: () => void;
  readonly track: (work: Promise<void>) => void;
}

type DatasourceReceiptKind = 'created' | 'consent' | 'read';

interface IDatasourceReceiptInvalidation {
  readonly session: EffectSession;
  readonly kind: DatasourceReceiptKind;
  readonly invalidate: (key: IConnectionInfoParams | undefined, source: 'datasource' | 'row') => void;
}

interface IConnectionConsent {
  crossedGap: boolean;
  declined: boolean;
  requestId?: string;
}

interface ConnectionWorkGeneration {
  readonly session: EffectSession;
  readonly lane: ConnectionWorkLane;
  readonly coverage: ConnectionListCoverage;
  readonly rows: ConnectionRows;
  readonly statuses: ConnectionReadStatuses;
  readonly consent: Map<string, IConnectionConsent>;
  readonly synchronizationRequests: Set<string>;
  invalidations: Array<ResourceKey<IConnectionInfoParams> | undefined>;
}

export class ConnectionReadSuperseded extends Error {}

export class ConnectionCommandPublicationError extends Error {
  constructor(
    readonly acknowledgement: Connection | true,
    cause: unknown,
  ) {
    super('The connection command was acknowledged but local synchronization failed', { cause });
  }
}

type ConnectionReadIncludes = CachedResourceIncludeArgs<Connection, ConnectionInfoIncludes>;

@injectable(() => [
  ProjectsService,
  ProjectInfoResource,
  DataSynchronizationService,
  WorkspaceConfigEventHandler,
  SessionDataResource,
  ConnectionAdmission,
  ConnectionInfoEventHandler,
  ConnectionStateEventHandler,
  UserInfoResource,
  NavTreeResource,
  ObjectSettingsEventHandler,
  EffectCompatibilityBootstrap,
  ConnectionReadDemand,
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
  private activeProjectsRevision = 0;
  private activeProjectSet = '';
  private clearRevision = 0;
  private work?: ConnectionWorkGeneration;
  private readonly listChanges = createAtom('Connection list coverage');
  private readonly rowChanges = createAtom('Connection rows');
  private readonly statusChanges = createAtom('Connection read statuses');
  private observingSession = false;
  private readonly driverRemovalOwners = new WeakSet<EffectSession>();
  private readonly idleOwners = new WeakSet<EffectSession>();
  private readonly admissions = new Set<IConnectionAdmission>();
  private readonly datasourceReceipts = new Set<IDatasourceReceiptInvalidation>();
  private readonly readGaps = new Set<object>();
  private readContinuity = new AbortController();
  private onConnectionActivationGap?: () => void;
  constructor(
    private readonly projectsService: ProjectsService,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly dataSynchronizationService: DataSynchronizationService,
    private readonly workspaceConfigEventHandler: WorkspaceConfigEventHandler,
    private readonly sessionDataResource: SessionDataResource,
    private readonly admission: ConnectionAdmission,
    private readonly connectionInfoEventHandler: ConnectionInfoEventHandler,
    private readonly connectionStateEventHandler: ConnectionStateEventHandler,
    private readonly userInfoResource: UserInfoResource,
    private readonly navTreeResource: NavTreeResource,
    private readonly objectSettingsEventHandler: ObjectSettingsEventHandler,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly readDemand: ConnectionReadDemand,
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
      create: action,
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

    let resumeTransport: (() => void) | undefined;
    const onContinuity = (continuous: boolean) => {
      if (continuous) {
        const resume = resumeTransport;
        resumeTransport = undefined;
        resume?.();
      } else {
        resumeTransport ??= this.beginConnectionReadGap();
      }
    };

    attach(this.sessionEvents.onTransportContinuity, onContinuity);
    retain(() => resumeTransport?.());
    onContinuity(!this.sessionEvents.isTransportInterrupted);

    attach(this.userInfoResource.onUserChange, () => {
      this.clear();
    });

    attach(this.userInfoResource.onDataOutdated, () => this.markOutdated());
    attach(this.projectInfoResource.onDataOutdated, () => this.markOutdated(CachedMapAllKey));

    attach(this.projectsService.onActiveProjectChange, data => {
      if (data.type === 'after') {
        this.captureActiveProjects();
      }
    });

    attach(this.sessionDataResource.onDataOutdated, () => {
      this.sessionUpdate = true;
      this.markOutdated();
    });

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
      this.publishReadContinuity(true);
    }
  }

  beginConnectionReadGap(): () => void {
    const gap = {};
    this.readGaps.add(gap);

    if (this.readGaps.size === 1) {
      this.readContinuity.abort();
      runInAction(() =>
        Atom.batch(() => {
          const work = this.currentWork();
          this.publishReadContinuity(true);

          for (const consent of work?.consent.values() ?? []) {
            consent.crossedGap = true;
          }

          work?.statuses.interruptReads();

          if (work?.consent.size) {
            work.statuses.update([...work.consent.keys()], status => ({ ...status, awaitingConsent: true }));
          }

          work?.coverage.invalidate(() => true);
          this.statusChanges.reportChanged();
          this.listChanges.reportChanged();
        }),
      );
    }

    return () => {
      if (this.readGaps.delete(gap) && this.readGaps.size === 0) {
        this.readContinuity = new AbortController();
        runInAction(() => {
          this.publishReadContinuity(false);
          this.statusChanges.reportChanged();
          this.listChanges.reportChanged();
        });
      }
    };
  }

  private publishReadContinuity(interrupted: boolean): void {
    const session = this.effects.applicationIfInitialized?.current;

    if (session?.active) {
      session.registry.set(connectionReadContinuity, { interrupted });
    }
  }

  captureReadContinuity(session: EffectSession): IConnectionReadFence {
    const interrupted = this.readContinuity.signal.aborted || this.sessionEvents.isTransportInterrupted;

    return captureConnectionReadFence(
      this.readContinuity.signal,
      () =>
        session.active && session === this.effects.applicationIfInitialized?.current && !interrupted && !this.sessionEvents.isTransportInterrupted,
    );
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

  private dataUpdate(key: ResourceKey<IConnectionInfoParams>): void {
    this.cleanError(key);
    this.onDataUpdate.execute(isResourceAlias(key) ? this.aliases.transformToAlias(key) : key);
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

  isLoading(key?: ResourceKey<IConnectionInfoParams>): boolean {
    return this.statusKeys(key, true).some(id => this.readStatus(id)?.loading === true);
  }

  isLoadable(key: ResourceKey<IConnectionInfoParams> = CachedMapAllKey, includes?: ConnectionReadIncludes): boolean {
    this.statusChanges.reportObserved();
    return (
      !this.readContinuity.signal.aborted &&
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

    if (this.readContinuity.signal.aborted || this.sessionEvents.isTransportInterrupted || (key && this.isReadAwaitingConsent(key))) {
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

  private markLoading(key: ResourceKey<IConnectionInfoParams>, loading: boolean): void {
    this.updateStatuses(key, status => (status.loading === loading ? status : { ...status, loading }));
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

  private markError(error: Error, key: ResourceKey<IConnectionInfoParams>): ResourceError {
    const work = this.currentWork();
    let cleared = false;
    const exception = new ResourceError(
      {
        cleanError: () => {
          cleared = false;

          if (work && work === this.currentWork()) {
            this.updateStatuses(key, status => {
              if (status.exception !== exception) {
                return status;
              }

              cleared = true;

              return { ...status, exception: null };
            });
          }
        },
        markOutdated: () => {
          if (cleared && work === this.currentWork() && !getFirstException(this.getException(key))) {
            this.markOutdated(key);
          }
        },
      },
      key,
      error.message,
      { cause: error },
    );

    this.updateStatuses(key, status => ({ ...status, exception, outdated: false }));
    this.onDataError.execute({ param: key, exception });

    return exception;
  }

  private statusId(key: ResourceKeyFlat<IConnectionInfoParams>): string {
    return isResourceAlias(key) ? this.aliases.transformToAlias(key).toString() : connectionRowIdentity(key);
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

  async waitLoad(): Promise<void> {
    await this.currentWork()?.lane.wait();
  }

  fenceConnectionRowReads(sessionIncarnation: string, key?: IConnectionInfoParams): void {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active || session.incarnation !== sessionIncarnation) {
      return;
    }

    for (const receipt of this.datasourceReceipts) {
      if (receipt.session === session && receipt.kind === 'read') {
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
    const work = this.currentWork();

    if (!work?.lane.executing) {
      this.markOutdatedSync(key ?? CachedMapAllKey);
      return;
    }

    if (!work.invalidations.some(queued => queued === key || (queued !== undefined && key !== undefined && this.isEqual(queued, key)))) {
      work.invalidations.push(key);
    }
  }

  private markOutdatedSync(key: ResourceKey<IConnectionInfoParams>): void {
    const scope = this.listScope(key);
    const projectIds = !scope ? ResourceKeyUtils.toArray(this.aliases.transformToKey(key)).map(target => target.projectId) : undefined;

    runInAction(() => {
      if (
        this.currentWork()?.coverage.invalidate(receipt => {
          if (scope?.kind === 'all') {
            return true;
          }

          if (scope?.kind === 'active') {
            return receipt.kind === 'active';
          }

          const affected = scope?.projectIds ?? projectIds ?? [];

          return affected.length > 0 && (receipt.kind === 'all' || receipt.projectIds.some(id => affected.includes(id)));
        })
      ) {
        this.listChanges.reportChanged();
      }

      const invalidate: Parameters<ConnectionReadStatuses['update']>[1] = status => ({
        ...status,
        invalidation: {},
        outdated: true,
        outdatedIncludes: status.includes,
      });

      let resolved = this.aliases.transformToKey(key);

      if (scope) {
        const projects = scope.kind === 'all' ? undefined : new Set(scope.projectIds);
        resolved = resourceKeyList(this.keys.filter(target => !projects || projects.has(target.projectId)));
        this.updateStatuses(key, invalidate);
        this.updateStatuses(resolved, invalidate);
      } else {
        this.updateStatuses(key, invalidate, true);
      }

      this.onDataOutdated.execute(resolved);
    });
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
      ...this.captureDatasourceReceipt(session, kind, changed => isConnectionInfoParamEqual(key, changed), active),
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

  private captureDatasourceReceipt(
    session: EffectSession,
    kind: DatasourceReceiptKind,
    matches: (key: IConnectionInfoParams) => boolean,
    active = () => true,
  ): Omit<IDatasourceEventReceipt, 'key'> & { readonly rowInvalidated: () => boolean } {
    const clear = this.clearRevision;
    let superseded: 'datasource' | 'row' | undefined;
    let tracked = 1;
    const release = () => {
      if (--tracked === 0) {
        this.datasourceReceipts.delete(receipt);
      }
    };

    const receipt: IDatasourceReceiptInvalidation = {
      session,
      kind,
      invalidate: (key, source) => {
        if (superseded !== 'datasource' && (!key || matches(key))) {
          superseded = source;

          if (source === 'datasource') {
            this.datasourceReceipts.delete(receipt);
          }
        }
      },
    };

    this.datasourceReceipts.add(receipt);

    return {
      current: () =>
        active() && session.active && this.effects.applicationIfInitialized?.current === session && clear === this.clearRevision && !superseded,
      rowInvalidated: () => superseded === 'row',
      release,
      track: work => {
        tracked++;
        void work.then(release, release);
      },
    };
  }

  private supersedeDatasourceReceipts(key: IConnectionInfoParams, skip?: DatasourceReceiptKind): void {
    for (const receipt of this.datasourceReceipts) {
      if (receipt.kind !== skip) {
        receipt.invalidate(key, 'datasource');
      }
    }

    const work = this.currentWork();
    const id = this.statusId(key);
    const consent = skip !== 'read' ? work?.consent.get(id) : undefined;

    if (work && consent) {
      work.consent.delete(id);
      this.updateStatuses(key, status => ({ ...status, awaitingConsent: false, invalidation: {} }));

      if (consent.requestId && ![...work.consent.values()].includes(consent)) {
        this.dataSynchronizationService.resolve(consent.requestId, false);
      }
    }
  }

  private confirmDatasourceEvent(session: EffectSession, receipts: IDatasourceEventReceipt[]): Promise<boolean> {
    const candidates = receipts.filter(receipt => receipt.current());
    const names = candidates.map(({ key }) => this.get(key)?.name).join('\n');

    return this.confirmConnectionSynchronization(
      session,
      candidates.map(receipt => receipt.key),
      names,
      () => candidates.some(receipt => receipt.current()),
    );
  }

  private async confirmConnectionSynchronization(
    session: EffectSession,
    keys: readonly IConnectionInfoParams[],
    names: string,
    current: () => boolean,
  ): Promise<boolean> {
    const admitted = () => session.active && session === this.effects.applicationIfInitialized?.current && current();

    if (!keys.length || !admitted()) {
      return false;
    }

    const work = this.connectionWork(session);
    const consent: IConnectionConsent = {
      crossedGap: this.readContinuity.signal.aborted || this.sessionEvents.isTransportInterrupted,
      declined: false,
    };

    if (this.currentWork() === work && admitted()) {
      runInAction(() =>
        Atom.batch(() => {
          for (const key of keys) {
            work.consent.set(this.statusId(key), consent);
            this.updateStatuses(key, status => ({ ...status, awaitingConsent: true, invalidation: {} }));
          }
        }),
      );
    }

    let accepted: boolean | undefined;
    let requestId: string | undefined;

    try {
      if (this.currentWork() !== work || !admitted() || !keys.some(key => work.consent.get(this.statusId(key)) === consent)) {
        return false;
      }

      const request = this.dataSynchronizationService.requestSynchronization('connection', names);
      requestId = consent.requestId = request.id;
      work.synchronizationRequests.add(request.id);

      if (this.currentWork() !== work || !admitted() || !keys.some(key => work.consent.get(this.statusId(key)) === consent)) {
        this.dataSynchronizationService.resolve(request.id, false);
      }

      accepted = await request.resolver;

      return accepted;
    } finally {
      if (requestId) {
        work.synchronizationRequests.delete(requestId);
      }

      if (work && this.currentWork() === work) {
        consent.declined = accepted === false;
        runInAction(() =>
          Atom.batch(() => {
            const allowedProjects = new Set<string>();

            for (const key of keys) {
              if (work.consent.get(this.statusId(key)) === consent) {
                if (!consent.declined) {
                  work.consent.delete(this.statusId(key));

                  if (consent.crossedGap) {
                    allowedProjects.add(key.projectId);
                  }
                }

                this.updateStatuses(key, status => ({ ...status, awaitingConsent: consent.declined && consent.crossedGap, invalidation: {} }));
              }
            }

            if (
              allowedProjects.size &&
              work.coverage.invalidate(scope => scope.kind === 'all' || scope.projectIds.some(id => allowedProjects.has(id)))
            ) {
              this.listChanges.reportChanged();
            }
          }),
        );
      }
    }
  }

  isReadAwaitingConsent(key: ResourceKey<IConnectionInfoParams>): boolean {
    return (
      !this.listScope(key) &&
      this.statusKeys(key, true).some(id => {
        const consent = this.currentWork()?.consent.get(id);
        return consent && (!consent.declined || consent.crossedGap);
      })
    );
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
    if (!NodeManagerUtils.isDatabaseObject(nodeId)) {
      return;
    }

    const node = this.navTreeResource.getNode(nodeId);

    if (!node || !node.objectId || !node.projectId) {
      return;
    }

    const connectionEnd = nodeId.indexOf(node.objectId);

    if (connectionEnd === -1) {
      return;
    }

    const connectionPart = nodeId.substring(0, connectionEnd + node.objectId.length);
    this.rowChanges.reportObserved();
    const byPath = this.currentWork()?.rows.findPath(connectionPart);

    if (byPath?.projectId === node.projectId) {
      return byPath;
    }

    const connectionId = this.getConnectionIdForNodeId(node.projectId, nodeId);

    if (connectionId) {
      return this.get(connectionId);
    }

    return undefined;
  }

  async create(projectId: string, config: ConnectionConfigInput): Promise<Connection> {
    const session = this.captureConnectionSession();
    const enter = this.captureConnectionCreation(session);
    const input = connectionCommandConfig(config);
    const { connection } = await runConnectionConfiguration(session, enter.requireCurrent, api => api.createConnection({ projectId, config: input }));

    const created = toCompatibleConnection(connection);
    this.assertCreatedProject(projectId, created);

    if (input.hidden || !enter.current()) {
      return created;
    }

    return this.add(created, true);
  }

  async searchDatabases(hosts: string | string[]): Promise<AdminConnectionSearchInfo[]> {
    const session = this.captureConnectionSession();
    const requested = typeof hosts === 'string' ? [hosts] : [...hosts];
    const { databases } = await runConnectionRead(
      session,
      () => this.assertConnectionSession(session),
      api => api.searchDatabases({ hosts: requested }),
    );

    return databases.map(database => ({ ...database, possibleDrivers: [...database.possibleDrivers] }));
  }

  async test(projectId: string, config: ConnectionConfigInput): Promise<TestConnectionMutation['connection']> {
    const session = this.captureConnectionSession();
    const input = connectionCommandConfig(config);
    const { connection } = await readConnectionConfiguration(
      session,
      () => this.assertConnectionSession(session),
      api => api.testConnection({ projectId, config: input }),
    );

    const { connectionError, connectTime, serverVersion, clientVersion, id } = connection;

    return {
      id,
      connectTime: connectTime ?? undefined,
      serverVersion: serverVersion ?? undefined,
      clientVersion: clientVersion ?? undefined,
      connectionError: connectionError
        ? {
            message: connectionError.message ?? undefined,
            errorCode: connectionError.errorCode ?? undefined,
            stackTrace: connectionError.stackTrace ?? undefined,
          }
        : undefined,
    };
  }

  async createFromNode(projectId: string, nodeId: string, nodeName: string): Promise<Connection> {
    const session = this.captureConnectionSession();
    const enter = this.captureConnectionCreation(session);
    const { connection } = await runConnectionCommand(session, enter.requireCurrent, api =>
      api.createConnectionFromNode({ projectId, nodePath: nodeId, config: { name: nodeName } }),
    );

    const created = toCompatibleConnection(connection);
    this.assertCreatedProject(projectId, created);

    return enter.current() ? this.add(created) : created;
  }

  private captureConnectionCreation(session: EffectSession) {
    const clear = this.clearRevision;
    const current = () => session.active && clear === this.clearRevision;

    return {
      current,
      requireCurrent: () => {
        if (!current()) {
          throw new Error('The connection creation was superseded');
        }
      },
    };
  }

  async add(connection: Connection, isNew = false): Promise<Connection> {
    const key = createConnectionParam(connection);
    const exists = this.has(key);

    const newConnection: NewConnection = {
      ...connection,
      [NEW_CONNECTION_SYMBOL]: isNew,
      timestamp: Date.now(),
    };

    const session = this.captureConnectionSession();
    const clear = this.clearRevision;
    this.supersedeDatasourceReceipts(key, exists ? 'created' : undefined);
    const receipt = this.captureDatasourceReceipt(session, 'created', target => isConnectionInfoParamEqual(key, target));

    try {
      this.publishRows(key, newConnection, 'listed');
      const observedConnection = this.get(key) ?? newConnection;

      if (!exists && receipt.current() && clear === this.clearRevision) {
        await this.notifyConnectionCreated(observedConnection, receipt);
      }

      return observedConnection;
    } finally {
      receipt.release();
    }
  }

  private async notifyConnectionCreated(connection: Connection, receipt: Pick<IDatasourceEventReceipt, 'current' | 'track'>): Promise<void> {
    const context = new ExecutionContext(connection);
    context.addContextCreators([[connectionCreateReceipt, () => receipt]]);
    await this.onConnectionCreate.execute(connection, context);
  }

  loadAccessSubjects(key: IConnectionInfoParams, isCurrent: () => boolean = () => true): Promise<AdminConnectionGrantInfo[]> {
    return this.withConnectionAdmission(key, async ({ session, enter }) => {
      const fence = this.captureReadContinuity(session);
      const confirm = () => {
        enter();
        this.assertReadAdmitted(key, fence);

        if (!isCurrent()) {
          throw new ConnectionReadSuperseded('The connection access read was superseded');
        }
      };

      const { subjects } = await fence.run(() => runConnectionRead(session, confirm, api => api.getConnectionAccess(key)));
      confirm();

      if (subjects.some(subject => subject.dataSourceId !== key.connectionId)) {
        throw new Error('The grant list did not match the requested connection');
      }

      return subjects.map(subject => ({ ...subject, subjectType: subject.subjectType as AdminSubjectType }));
    });
  }

  addConnectionsAccess(connectionKey: IConnectionInfoParams, subjects: string[]): Promise<void> {
    return this.changeConnectionsAccess(connectionKey, subjects, 'grant');
  }

  deleteConnectionsAccess(connectionKey: IConnectionInfoParams, subjects: string[]): Promise<void> {
    return this.changeConnectionsAccess(connectionKey, subjects, 'revoke');
  }

  private changeConnectionsAccess(
    { projectId, connectionId }: IConnectionInfoParams,
    subjects: readonly string[],
    change: 'grant' | 'revoke',
  ): Promise<void> {
    return this.captureConnectionAccessChange(projectId, [connectionId], subjects, change).run();
  }

  captureConnectionAccessChange(
    projectId: string,
    connectionIds: readonly string[],
    subjects: readonly string[],
    change: 'grant' | 'revoke',
  ): { run: (isCurrent?: () => boolean) => Promise<void> } {
    const { session, current } = this.captureConnectionAccessScope();
    const variables = { projectId, connectionIds: [...new Set(connectionIds)], subjects: [...new Set(subjects)] };

    return {
      run: async (isCurrent = () => true) => {
        if (!current() || !isCurrent()) {
          throw new ConnectionReadSuperseded('The connection access change was superseded');
        }

        const admissions = variables.connectionIds.map(connectionId => this.captureConnectionAdmission(session, { projectId, connectionId }));
        const enter = () => {
          if (!current() || !isCurrent()) {
            throw new ConnectionReadSuperseded('The connection access change was superseded');
          }

          for (const admission of admissions) {
            admission.enter();
          }
        };

        try {
          const acknowledged = await runConnectionCommand(session, enter, api =>
            change === 'grant'
              ? api.addConnectionsAccess(variables).pipe(Effect.map(result => result.addConnectionsAccess))
              : api.deleteConnectionsAccess(variables).pipe(Effect.map(result => result.deleteConnectionsAccess)),
          );

          if (acknowledged !== true) {
            throw new Error('The connection access change was not acknowledged');
          }
        } finally {
          for (const admission of admissions) {
            admission.release();
          }
        }
      },
    };
  }

  captureConnectionAccessScope(): { readonly session: EffectSession; readonly current: () => boolean } {
    const session = this.captureConnectionSession();
    const clear = this.clearRevision;

    return { session, current: () => session.active && this.clearRevision === clear };
  }

  async init(config: ConnectionInitConfig): Promise<Connection> {
    const { networkCredentials, ...options } = structuredClone(toJS(config));
    const input = {
      ...options,
      networkCredentials: networkCredentials && (Array.isArray(networkCredentials) ? networkCredentials : [networkCredentials]),
    };

    const key: IConnectionInfoParams = { projectId: input.projectId, connectionId: input.connectionId };

    return await this.withConnectionAdmission(key, admission =>
      this.scheduleConnectionCommand(
        key,
        admission,
        async () => {
          const work = this.currentWork();
          this.updateStatuses(key, status => ({ ...status, connecting: true }));

          try {
            const { connection } = await runConnectionCommand(admission.session, admission.enter, api => api.initConnection(input));
            return this.matchConnectionAcknowledgement(key, toCompatibleConnection(connection));
          } finally {
            if (work === this.currentWork() && admission.current()) {
              this.updateStatuses(key, status => ({ ...status, connecting: false }));
            }
          }
        },
        connection => this.publishConnectionAcknowledgement(key, connection, admission.current),
      ),
    );
  }

  async update({ projectId, connectionId }: IConnectionInfoParams, config: ConnectionConfigInput): Promise<DatabaseConnection> {
    const key = { projectId, connectionId };
    const input = connectionCommandConfig(config);

    return await this.withConnectionAdmission(key, admission =>
      this.scheduleConnectionCommand(
        key,
        admission,
        async () => {
          const { connection } = await runConnectionConfiguration(admission.session, admission.enter, api =>
            api.updateConnection({ projectId, config: input }),
          );

          return this.matchConnectionAcknowledgement(key, toCompatibleConnection(connection));
        },
        connection => {
          this.supersedeDatasourceReceipts(key);
          return input.hidden
            ? connection
            : this.publishConnectionAcknowledgement(key, connection, admission.current, input.hidden === false ? 'listed' : undefined);
        },
      ),
    );
  }

  close({ projectId, connectionId }: IConnectionInfoParams): Promise<Connection> {
    const key = { projectId, connectionId };

    return this.withConnectionAdmission(key, admission =>
      this.scheduleConnectionCommand(
        key,
        admission,
        async () => {
          const { connection } = await runConnectionCommand(admission.session, admission.enter, api => api.closeConnection(key));
          return this.matchConnectionAcknowledgement(key, toCompatibleConnection(connection));
        },
        connection => this.publishConnectionAcknowledgement(key, connection, admission.current),
      ),
    );
  }

  async getConnectionDriverProperties(projectId: string, config: ConnectionConfigInput): Promise<IObjectPropertyInfo[]> {
    const session = this.captureConnectionSession();
    const options = connectionCommandConfig(config);

    // Omit draft properties: the backend would echo them instead of the effective values.
    delete options.properties;

    return await readEffectiveDriverProperties(session, { projectId, config: options });
  }

  readProviderProperties(key: IConnectionInfoParams): Promise<Record<string, unknown> | undefined> {
    return this.readStoredProperties('provider', key);
  }

  readConnectionSummary({ projectId, connectionId }: IConnectionInfoParams): Promise<{
    readonly value: Pick<Connection, 'driverId' | 'name' | 'folder' | 'description'>;
    readonly isCurrent: () => boolean;
  }> {
    const key = { projectId, connectionId };

    return this.withConnectionAdmission(key, async ({ session, current }) => {
      const fence = this.captureReadContinuity(session);
      const connection = await this.load(key);
      const isCurrent = () => fence.current() && current() && this.get(key) === connection && !this.isOutdated(key);

      if (!connection || !isCurrent()) {
        throw new Error('The connection summary read was superseded');
      }

      const { driverId, name, folder, description } = connection;

      return { value: { driverId, name, folder, description }, isCurrent };
    });
  }

  readConnectionMetadata<A, E>(
    { projectId, connectionId }: IConnectionInfoParams,
    read: (transport: GraphQLTransport['Service'], key: IConnectionInfoParams, enter: () => void) => Effect.Effect<A, E>,
  ): Promise<{ readonly value: A; readonly isCurrent: () => boolean }> {
    const key = { projectId, connectionId };

    return this.withConnectionAdmission(key, async ({ session, current }) => {
      const fence = this.captureReadContinuity(session);
      const loaded = await this.load(key);
      const isCurrent = () => fence.current() && current() && !!loaded && this.get(key) === loaded && !this.isOutdated(key);
      const assertCurrent = () => {
        this.assertReadAdmitted(key, fence);

        if (!isCurrent()) {
          throw new Error('The connection metadata read is no longer admitted');
        }
      };

      assertCurrent();
      const result = await fence.run(() =>
        Effect.runPromise(
          session.run(
            Effect.gen(function* readAdmittedConnectionMetadata() {
              const transport = yield* Atom.get(sessionGraphQLTransport);

              if (!transport) {
                return yield* Effect.fail(new Error('The connection metadata session has no GraphQL transport'));
              }

              return yield* read(transport, key, assertCurrent);
            }),
          ),
        ),
      );

      assertCurrent();

      return { value: structuredClone(result), isCurrent };
    });
  }

  readCustomOptions({ projectId, connectionId }: IConnectionInfoParams): Promise<ConnectionInfoCustomOptions> {
    const key = { projectId, connectionId };

    return this.withConnectionAdmission(key, async ({ session, enter }) => {
      const fence = this.captureReadContinuity(session);
      const assertCurrent = () => {
        enter();
        this.assertReadAdmitted(key, fence);
      };

      const connection = await this.load(key);
      assertCurrent();

      if (!connection) {
        throw new Error(`Connection is not found (${connectionId})`);
      }

      const result = await fence.run(() => Effect.runPromise(readConnectionCustomOptions(session, key, assertCurrent)));
      assertCurrent();
      const options = result.find(candidate => candidate.id === connectionId && candidate.projectId === projectId);

      if (!options) {
        throw new Error(`Connection is not found (${connectionId})`);
      }

      return structuredClone(options);
    });
  }

  readNetworkHandlers({ projectId, connectionId }: IConnectionInfoParams): Promise<ReadonlyArray<ConnectionNetworkHandler>> {
    const key = { projectId, connectionId };

    return this.withConnectionAdmission(key, async ({ session, enter }) => {
      const fence = this.captureReadContinuity(session);
      const connection = await this.load(key);
      enter();
      this.assertReadAdmitted(key, fence);

      if (!connection) {
        throw new Error(`Connection is not found (${connectionId})`);
      }

      const handlers = await fence.run(() => connectionNetworkHandlers.read(session, this, key));
      enter();
      this.assertReadAdmitted(key, fence);

      return handlers;
    });
  }

  readDriverProperties(key: IConnectionInfoParams): Promise<Record<string, unknown> | undefined> {
    return this.readStoredProperties('driver', key);
  }

  private readStoredProperties(
    kind: 'driver' | 'provider',
    { projectId, connectionId }: IConnectionInfoParams,
  ): Promise<Record<string, unknown> | undefined> {
    const key = { projectId, connectionId };

    return this.withConnectionAdmission(key, async ({ session, enter }) => {
      const fence = this.captureReadContinuity(session);
      const assertCurrent = () => {
        enter();
        this.assertReadAdmitted(key, fence);
      };

      const connection = await this.load(key);
      assertCurrent();

      if (!connection) {
        throw new Error(`Connection is not found (${connectionId})`);
      }

      const properties = await fence.run(() => readStoredConnectionProperties(kind, session, key, assertCurrent));
      assertCurrent();

      return properties;
    });
  }

  deleteConnection(key: IConnectionInfoParams): Promise<void>;
  deleteConnection(key: ResourceKeyList<IConnectionInfoParams>): Promise<void>;
  deleteConnection(key: ResourceKey<IConnectionInfoParams>): Promise<void>;
  async deleteConnection(key: ResourceKey<IConnectionInfoParams>): Promise<void> {
    const session = this.captureConnectionSession();
    const clear = this.clearRevision;
    const keys = this.aliases.transformToKey(key);
    const confirmed = resourceKeyList<IConnectionInfoParams>([]);
    const admissions = ResourceKeyUtils.toArray(keys).map(({ projectId, connectionId }) => {
      const target = { projectId, connectionId };

      return [target, this.captureConnectionAdmission(session, target)] as const;
    });

    try {
      for (const [target, admission] of admissions) {
        await this.scheduleConnectionCommand(
          target,
          admission,
          async () => {
            const response = await runConnectionCommand(session, admission.enter, api => api.deleteConnection(target));

            if (!response.deleteConnection) {
              throw new Error(`Connection deletion was not acknowledged (${target.connectionId})`);
            }

            return true as const;
          },
          acknowledgement => {
            this.supersedeDatasourceReceipts(target);
            this.delete(target);
            confirmed.push(target);

            return acknowledgement;
          },
        );
      }
    } finally {
      for (const [, admission] of admissions) {
        admission.release();
      }

      if (confirmed.length && session.active && clear === this.clearRevision) {
        this.onDataOutdated.execute(confirmed);
      }
    }
  }

  private matchConnectionAcknowledgement(key: IConnectionInfoParams, connection: Connection): Connection {
    if (!isConnectionInfoParamEqual(key, createConnectionParam(connection))) {
      throw new Error(`Connection acknowledgement did not match the requested key (${key.connectionId})`);
    }

    return connection;
  }

  private publishConnectionAcknowledgement(
    key: IConnectionInfoParams,
    connection: Connection,
    current: () => boolean,
    visibility?: 'listed',
  ): Connection {
    this.publishRows(key, connection, visibility);

    if (current()) {
      this.onDataOutdated.execute(key);
    }

    return current() ? (this.get(key) ?? connection) : connection;
  }

  private async scheduleConnectionCommand<T extends Connection | true>(
    key: IConnectionInfoParams,
    admission: ReturnType<ConnectionInfoResource['captureConnectionAdmission']>,
    command: () => Promise<T>,
    publish: (acknowledgement: T) => T,
  ): Promise<T> {
    const { session, current, enter } = admission;
    enter();
    const admitted = await this.admission.admit(session, enter);
    enter();

    if (!admitted) {
      throw new Error('The connection command was not admitted');
    }

    const work = this.connectionWork(session);

    return work.lane.run(
      async () => {
        enter();
        this.markLoading(key, true);
        let acknowledgement: T;

        try {
          acknowledgement = await command();
        } finally {
          if (current()) {
            this.markLoading(key, false);
          }
        }

        if (!current()) {
          return acknowledgement;
        }

        try {
          return runInAction(() => {
            const result = publish(acknowledgement);

            if (current()) {
              this.dataUpdate(key);
            }

            return result;
          });
        } catch (cause) {
          throw new ConnectionCommandPublicationError(acknowledgement, cause);
        }
      },
      () => this.flushConnectionInvalidations(work),
    );
  }

  private assertCreatedProject(projectId: string, connection: Connection): void {
    if (connection.projectId !== projectId) {
      throw new Error(`Connection creation acknowledgement did not match the requested project (${projectId})`);
    }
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

    const application = this.effects.application;

    if (!this.observingSession) {
      this.observingSession = true;
      application.registry.subscribe(application.session, () => {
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
      });
    }

    const work: ConnectionWorkGeneration = {
      session,
      lane: new ConnectionWorkLane(),
      coverage: new ConnectionListCoverage(session),
      rows: new ConnectionRows(session),
      statuses: new ConnectionReadStatuses(session),
      consent: new Map(),
      synchronizationRequests: new Set(),
      invalidations: [],
    };

    this.work = work;
    this.startIdleInvalidation(session);
    this.startDriverRemovalObserver(session);

    return work;
  }

  private cancelSynchronizationRequests(work: ConnectionWorkGeneration | undefined): void {
    for (const id of work?.synchronizationRequests ?? []) {
      this.dataSynchronizationService.resolve(id, false);
    }

    work?.synchronizationRequests.clear();
  }

  private startDriverRemovalObserver(session: EffectSession): void {
    if (this.driverRemovalOwners.has(session)) {
      return;
    }

    this.driverRemovalOwners.add(session);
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

  private startIdleInvalidation(session: EffectSession): void {
    if (this.idleOwners.has(session)) {
      return;
    }

    this.idleOwners.add(session);
    const check = Effect.sync(() => {
      if (this.currentWork()?.session === session && !this.readDemand.isRetained(session) && !this.isOutdated()) {
        this.markOutdated();
      }
    });

    const loop = Effect.forever(Effect.andThen(Effect.sleep('5 minutes'), check));
    void Effect.runPromiseExit(session.run(loop));
  }

  private flushConnectionInvalidations(work: ConnectionWorkGeneration): void {
    const keys = work.invalidations;
    work.invalidations = [];

    for (const key of keys) {
      if (this.currentWork() !== work) {
        break;
      }

      try {
        this.markOutdatedSync(key ?? CachedMapAllKey);
      } catch (cause) {
        this.logger.error(`Connection invalidation notification failed: ${String(cause)}`);
      }
    }
  }

  private captureConnectionAdmission(session: EffectSession, key: IConnectionInfoParams) {
    let invalidated = false;
    const admission: IConnectionAdmission = {
      invalidate: removed => {
        if (!removed || isConnectionInfoParamEqual(key, removed)) {
          invalidated = true;
        }
      },
    };

    this.admissions.add(admission);
    const current = () => session.active && !invalidated;

    return {
      session,
      current,
      enter: () => {
        if (!current()) {
          throw new Error('The connection command was superseded');
        }
      },
      release: () => this.admissions.delete(admission),
    };
  }

  private async withConnectionAdmission<A>(
    key: IConnectionInfoParams,
    run: (admission: ReturnType<ConnectionInfoResource['captureConnectionAdmission']>) => Promise<A>,
  ): Promise<A> {
    const admission = this.captureConnectionAdmission(this.captureConnectionSession(), key);

    try {
      return await run(admission);
    } finally {
      admission.release();
    }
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

  private captureActiveProjects() {
    const ids = this.activeProjectIds();
    const set = JSON.stringify(ids);

    if (set !== this.activeProjectSet) {
      this.activeProjectSet = set;
      this.activeProjectsRevision++;
      this.cleanError(ConnectionInfoActiveProjectKey);
      this.markOutdatedSync(ConnectionInfoActiveProjectKey);
    }

    return { ids, revision: this.activeProjectsRevision };
  }

  private activeProjectIds(): string[] {
    return [...new Set(this.projectsService.activeProjects.map(project => project.id))].sort();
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
    const fence = this.captureReadContinuity(session);
    fence.enter();
    const owner = this.captureConnectionCreation(session);
    const normalized = isResourceAlias(key) ? this.aliases.transformToAlias(key) : key;
    const scope = this.listScope(normalized);
    const selected = scope ? [] : ResourceKeyUtils.toArray(this.aliases.transformToKey(normalized));
    const matches = (changed: IConnectionInfoParams) => {
      if (scope?.kind === 'all') {
        return true;
      }

      if (scope?.kind === 'active') {
        return this.activeProjectIds().includes(changed.projectId);
      }

      return scope ? scope.projectIds.includes(changed.projectId) : selected.some(target => isConnectionInfoParamEqual(target, changed));
    };

    let forceRead = event?.forceRead === true;

    while (true) {
      const receipt = this.captureDatasourceReceipt(session, 'read', matches);

      try {
        const loaded = await fence.run(() =>
          this.loadDataForOwner(
            normalized,
            refresh,
            includes,
            session,
            fence,
            () => fence.current() && receipt.current() && (!event || event.current()),
            owner.current,
            forceRead,
          ),
        );

        if (!receipt.current() || event?.current() === false) {
          throw new ConnectionReadSuperseded('The connection row read was superseded before delivery');
        }

        if (!event) {
          this.assertReadAdmitted(key, fence);
        }

        return accept(loaded);
      } catch (error) {
        if (!receipt.rowInvalidated()) {
          throw error;
        }

        this.assertReadAdmitted(key, fence);

        if (event || !owner.current()) {
          throw new ConnectionReadSuperseded('The connection row read crossed an ingress invalidation');
        }

        forceRead = true;
      } finally {
        receipt.release();
      }
    }
  }

  private async loadDataForOwner(
    normalized: ResourceKey<IConnectionInfoParams>,
    refresh: boolean,
    includes: ConnectionReadIncludes | undefined,
    session: EffectSession,
    fence: ReturnType<ConnectionInfoResource['captureReadContinuity']>,
    current: () => boolean,
    ownerCurrent: () => boolean,
    forceRead = false,
  ): Promise<boolean> {
    const active = this.aliases.isAlias(normalized, ConnectionInfoActiveProjectKey);
    const enter = () => {
      this.assertReadAdmitted(normalized, fence);

      if (!current()) {
        throw new ConnectionReadSuperseded('The queued connection info read was superseded');
      }
    };

    enter();

    if (active) {
      this.captureActiveProjects();
    }

    if (!refresh && !forceRead) {
      const exception = getFirstException(this.getException(normalized));

      if (exception) {
        throw exception;
      }

      if (!this.isLoadable(normalized, includes)) {
        return false;
      }
    }

    if (!this.listScope(normalized)) {
      this.connectionWork(session).statuses.update(this.statusKeys(normalized, true), status =>
        status.needsExactRead ? status : { ...status, needsExactRead: true },
      );
    }

    const admitted = await this.admission.admit(session, enter);
    enter();

    if (!admitted) {
      return false;
    }

    const work = this.connectionWork(session);

    return work.lane.run(
      async () => {
        enter();

        if (active) {
          this.captureActiveProjects();
        }

        if (!refresh && !forceRead) {
          const exception = getFirstException(this.getException(normalized));

          if (exception) {
            throw exception;
          }

          if (!this.isLoadable(normalized, includes)) {
            return false;
          }
        }

        if (refresh) {
          this.markOutdatedSync(normalized);
        }

        enter();

        this.markLoading(normalized, true);

        try {
          while (current()) {
            const membership = active ? this.captureActiveProjects() : undefined;

            try {
              await fence.run(() => this.readRows(normalized, session, current, enter, membership));
            } catch (error) {
              if (membership && current() && membership.revision !== this.captureActiveProjects().revision) {
                continue;
              }

              throw error;
            }

            if (!current()) {
              break;
            }

            if (membership && membership.revision !== this.captureActiveProjects().revision) {
              continue;
            }

            runInAction(() =>
              Atom.batch(() => {
                enter();
                const scope = this.listScope(normalized);

                if (scope) {
                  work.coverage.accept(scope);
                  this.listChanges.reportChanged();
                } else {
                  this.markUpdated(normalized);
                  this.markLoaded(normalized, includes);
                }

                this.markLoading(normalized, false);
                this.dataUpdate(normalized);
              }),
            );

            return true;
          }

          throw new ConnectionReadSuperseded('The connection info read was superseded');
        } catch (error) {
          this.assertReadAdmitted(normalized, fence);

          if (current() && !(error instanceof ConnectionReadSuperseded) && !isConnectionReadBlocked(error)) {
            this.markError(error instanceof Error ? error : new Error('Connection info could not be read', { cause: error }), normalized);
          }

          throw error;
        } finally {
          if (ownerCurrent() && this.currentWork() === work) {
            this.markLoading(normalized, false);
          }
        }
      },
      () => this.flushConnectionInvalidations(work),
    );
  }

  private async readRows(
    key: ResourceKey<IConnectionInfoParams>,
    session: EffectSession,
    current: () => boolean,
    enter: () => void,
    membership: ReturnType<ConnectionInfoResource['captureActiveProjects']> | undefined,
  ): Promise<void> {
    const activeProjectList = this.aliases.isAlias(key, ConnectionInfoActiveProjectKey);
    const projectList = this.aliases.isAlias(key, ConnectionInfoProjectKey);
    const list = activeProjectList || projectList || this.aliases.isAlias(key, CachedMapAllKey);
    const projectIds = membership?.ids ?? (projectList ? [...projectList.options.projectIds] : undefined);

    const projects = projectIds && new Set(projectIds);
    const requested = list
      ? []
      : ResourceKeyUtils.toArray(this.aliases.transformToKey(key)).map(({ projectId, connectionId }) => ({ projectId, connectionId }));

    const identity = ({ projectId, connectionId }: IConnectionInfoParams) => JSON.stringify([projectId, connectionId]);
    const candidates = list ? this.listedKeys(projects) : requested;
    const before = list ? this.keys.filter(key => !projects || projects.has(key.projectId)) : requested;
    const observed = new Map(before.map(key => [identity(key), this.get(key)]));

    let invalidated = false;
    const read: IConnectionAdmission = {
      invalidate: removed => {
        if (
          !removed ||
          (list ? !projects || projects.has(removed.projectId) : requested.some(target => isConnectionInfoParamEqual(target, removed)))
        ) {
          invalidated = true;
        }
      },
    };

    const assertCurrent = () => {
      enter();

      if (!session.active || !current() || invalidated || (membership && membership.revision !== this.captureActiveProjects().revision)) {
        throw new ConnectionReadSuperseded('The connection info read was superseded');
      }
    };

    this.admissions.add(read);

    try {
      const connectionsList: Connection[] = [];

      if (list) {
        const connections = projectIds?.length === 0 ? [] : await readConnectionInfo(session, { projectIds }, assertCurrent);

        if (projects && connections.some(connection => !projects.has(connection.projectId))) {
          throw new Error('Connection info returned a connection outside the requested projects');
        }

        connectionsList.push(...connections);
      } else {
        for (const selected of requested) {
          const connections = await readConnectionInfo(session, selected, assertCurrent);
          const connection = connections.find(candidate => isConnectionInfoParamEqual(selected, createConnectionParam(candidate)));

          if (!connection) {
            throw new Error(`Connection is not found (${selected.connectionId})`);
          }

          connectionsList.push(connection);
        }
      }

      assertCurrent();
      this.admissions.delete(read);

      runInAction(() =>
        Atom.batch(() => {
          if (list) {
            const received = new Set(connectionsList.map(connection => JSON.stringify([connection.projectId, connection.id])));
            const removed = candidates.filter(
              key => !received.has(identity(key)) && !this.isReadAwaitingConsent(key) && this.get(key) === observed.get(identity(key)),
            );

            const work = this.currentWork();

            if (work && removed.length) {
              for (const target of removed) {
                work.rows.unlist(target);
              }

              this.updateStatuses(resourceKeyList(removed), status => ({
                ...status,
                invalidation: {},
                needsExactRead: true,
                outdated: true,
                exception: null,
                outdatedIncludes: status.includes,
              }));

              this.rowChanges.reportChanged();
            }
          }

          assertCurrent();
          const accepted = connectionsList.filter(connection => {
            const key = createConnectionParam(connection);
            return !this.isReadAwaitingConsent(key) && this.get(key) === observed.get(identity(key));
          });

          this.publishRows(
            resourceKeyList(accepted.map(createConnectionParam)),
            accepted,
            list ? 'listed' : undefined,
            current,
            list ? target => !this.currentWork()?.statuses.get(this.statusId(target)).needsExactRead : undefined,
          );
        }),
      );

      assertCurrent();
      this.sessionUpdate = false;
    } finally {
      this.admissions.delete(read);
    }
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
    const admission = session?.active && this.isConnected(key) ? this.captureConnectionAdmission(session, key) : undefined;
    const name = admission ? (this.get(key)?.name ?? '') : '';
    const compatibilityCurrent = this.captureDatasourceCompatibility();
    const current = () =>
      active() &&
      this.onConnectionActivationGap === missed &&
      this.effects.applicationIfInitialized?.current === session &&
      compatibilityCurrent() &&
      admission?.current() === true;

    try {
      missed();

      if (admission && current()) {
        await this.confirmConnectionSynchronization(admission.session, [key], name, current);
      }
    } finally {
      admission?.release();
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

    const admission = this.captureConnectionAdmission(session, key);
    const current = () => receiving() && admission.current();

    try {
      if (this.isConnected(key)) {
        const connection = this.get(key);
        const state = await this.confirmConnectionSynchronization(session, [key], connection?.name ?? '', current);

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
    } finally {
      admission.release();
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
      this.statusChanges.reportChanged();
    });
  }

  private dataGet(key: IConnectionInfoParams): Connection | undefined {
    this.rowChanges.reportObserved();
    return this.currentWork()?.rows.find(key)?.value;
  }

  private dataDelete(key: IConnectionInfoParams): void {
    for (const admission of this.admissions) {
      admission.invalidate(key);
    }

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
    this.datasourceReceipts.clear();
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

    for (const admission of this.admissions) {
      admission.invalidate();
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

function connectionCommandConfig(config: ConnectionConfigInput) {
  const { networkHandlersConfig, ...options } = structuredClone(toJS(config));

  return {
    ...options,
    networkHandlersConfig: networkHandlersConfig && (Array.isArray(networkHandlersConfig) ? networkHandlersConfig : [networkHandlersConfig]),
  };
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
