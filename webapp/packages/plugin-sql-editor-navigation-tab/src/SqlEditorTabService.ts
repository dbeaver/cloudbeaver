/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, createAtom } from 'mobx';
import { createElement } from 'react';

import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  ConnectionExecutionContexts,
  ConnectionExecutionContextService,
  ConnectionInfoActiveProjectKey,
  ConnectionInfoResource,
  connectionProvider,
  connectionSetter,
  ConnectionsManagerService,
  ConnectionContainers,
  createConnectionParam,
  executionContextProvider,
  getRealExecutionContextId,
  isConnectionInfoParamEqual,
  type ICatalogData,
  type IConnectionExecutionContext,
  type IConnectionExecutionContextInfo,
  type IConnectionExecutorData,
  type IConnectionInfoParams,
  objectCatalogProvider,
  objectCatalogSetter,
  objectLoaderProvider,
  objectSchemaProvider,
  objectSchemaSetter,
  registerConnectionDisconnectHandler,
} from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { Executor, ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { NavTreeResource, NodeManagerUtils, objectNavNodeProvider } from '@cloudbeaver/core-navigation-tree';
import { projectProvider, projectSetter, projectSetterState } from '@cloudbeaver/core-projects';
import { resourceKeyList, type ResourceKeySimple } from '@cloudbeaver/core-resource';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import type { NavNodeInfoFragment } from '@cloudbeaver/core-sdk';
import { type ITab, type ITabOptions, NavigationTabsService, TabHandler, type TabHandlerPanelComponent } from '@cloudbeaver/plugin-navigation-tabs';
import {
  ESqlDataSourceFeatures,
  type ISqlDataSource,
  type ISqlDataSourceOptions,
  type ISQLDatasourceUpdateData,
  type ISqlEditorTabState,
  type QueryDataSource,
  SQL_EDITOR_TAB_STATE_SCHEMA,
  SqlDataSourceService,
  SqlEditorModelService,
  SqlEditorService,
  SqlQueryService,
  SqlQueryServiceContext,
  SqlResultTabsService,
} from '@cloudbeaver/plugin-sql-editor';

import { bindSqlEditorTabMutation } from './bindSqlEditorTabMutation.js';
import { bindSqlEditorTabComponent } from './bindSqlEditorTabComponent.js';
import { isSQLEditorTab } from './isSQLEditorTab.js';
import { sqlEditorTabHandlerKey } from './sqlEditorTabHandlerKey.js';
import { subscribeSqlExecutionContext } from './subscribeSqlExecutionContext.js';

const SqlEditorPanel = importLazyComponent(() => import('./SqlEditorPanel.js').then(m => m.SqlEditorPanel));

@injectable(() => [
  NavigationTabsService,
  NotificationService,
  SqlEditorService,
  SqlResultTabsService,
  ConnectionExecutionContextService,
  ConnectionExecutionContexts,
  ConnectionInfoResource,
  NavTreeResource,
  SqlDataSourceService,
  ConnectionsManagerService,
  ConnectionContainers,
  CommonDialogService,
  SqlEditorModelService,
  SqlQueryService,
])
export class SqlEditorTabService extends Bootstrap {
  get sqlEditorTabs(): ITab<ISqlEditorTabState>[] {
    return Array.from(this.navigationTabsService.findTabs<ISqlEditorTabState>(isSQLEditorTab));
  }

  readonly tabHandler: TabHandler<ISqlEditorTabState>;
  readonly onCanClose: Executor<ITab<ISqlEditorTabState>>;
  private readonly closingTabs = new WeakMap<ITab<ISqlEditorTabState>, Promise<void>>();

  constructor(
    private readonly navigationTabsService: NavigationTabsService,
    private readonly notificationService: NotificationService,
    private readonly sqlEditorService: SqlEditorService,
    private readonly sqlResultTabsService: SqlResultTabsService,
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
    private readonly connectionExecutionContexts: ConnectionExecutionContexts,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly navTreeResource: NavTreeResource,
    private readonly sqlDataSourceService: SqlDataSourceService,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly connectionContainers: ConnectionContainers,
    private readonly commonDialogService: CommonDialogService,
    private readonly sqlEditorModelService: SqlEditorModelService,
    sqlQueryService?: SqlQueryService,
  ) {
    super();

    this.onCanClose = new Executor();
    const Panel: TabHandlerPanelComponent<ISqlEditorTabState> = props =>
      createElement(
        SqlQueryServiceContext,
        { value: sqlQueryService },
        createElement(SqlEditorPanel, {
          ...props,
          models: sqlEditorModelService,
          dataSources: sqlDataSourceService,
          editorService: sqlEditorService,
        }),
      );

    const Tab = bindSqlEditorTabComponent(sqlDataSourceService);

    this.tabHandler = this.navigationTabsService.registerTabHandler<ISqlEditorTabState>({
      key: sqlEditorTabHandlerKey,
      draftObservation: 'explicit',
      getTabComponent: () => Tab,
      getPanelComponent: () => Panel,
      onRestore: this.handleTabRestore.bind(this),
      onUnload: this.handleTabUnload.bind(this),
      onClose: this.handleTabClose.bind(this),
      onCloseSilent: this.handleTabCloseSilent.bind(this),
      canClose: this.handleCanTabClose.bind(this),
      extensions: [
        objectNavNodeProvider(this.getNavNode.bind(this)),
        projectSetterState(this.getProjectSetState.bind(this)),
        projectProvider(this.getProjectId.bind(this)),
        connectionProvider(this.getConnectionId.bind(this), {
          getSnapshot: tab => {
            const source = this.sqlDataSourceService.getDataSourceSnapshot(tab.handlerState.editorId);

            return this.sqlDataSourceService.getExecutionContext(source) ?? source;
          },
          subscribe: (tab, listener) => this.subscribeConnectionProvider(tab.handlerState.editorId, listener),
        }),
        objectCatalogProvider(this.getObjectCatalogId.bind(this)),
        objectLoaderProvider(this.getObjectLoader.bind(this)),
        objectSchemaProvider(this.getObjectSchemaId.bind(this)),
        executionContextProvider(this.getExecutionContext.bind(this), tab =>
          subscribeSqlExecutionContext(this.sqlDataSourceService, this.connectionExecutionContexts, tab.handlerState.editorId),
        ),
        projectSetter(this.setProjectId.bind(this)),
        connectionSetter((connectionId, tab) => this.setConnectionId(tab, connectionId)),
        objectCatalogSetter(this.setObjectCatalogId.bind(this)),
        objectSchemaSetter(this.setObjectSchemaId.bind(this)),
      ],
    });
  }

  override register(): void {
    this.registerWithApplicationRegistration();
  }

  registerWithApplicationRegistration(registration?: ApplicationRegistration): void {
    this.sqlDataSourceService.onUpdate.addHandler(this.sourceUpdated);

    const { onDisconnect } = this.connectionsManagerService;
    const handler = this.disconnectHandler.bind(this);

    if (registration) {
      registerConnectionDisconnectHandler(registration, onDisconnect, handler);
    } else {
      onDisconnect.addHandler(handler);
    }

    this.connectionInfoResource.onItemDelete.addHandler(this.connectionDeleted);
    this.connectionExecutionContexts.onUpdated.addHandler(this.contextUpdated);
    this.connectionExecutionContexts.onRemoved.addHandler(this.contextDeleted);
  }

  private readonly sourceUpdated = this.syncDatasourceUpdate.bind(this);
  private readonly connectionDeleted = this.handleConnectionDelete.bind(this);
  private readonly contextUpdated = this.handleExecutionContextUpdate.bind(this);
  private readonly contextDeleted = this.handleExecutionContextDelete.bind(this);

  protected override dispose(): void {
    this.sqlDataSourceService.onUpdate.removeHandler(this.sourceUpdated);
    this.connectionInfoResource.onItemDelete.removeHandler(this.connectionDeleted);
    this.connectionExecutionContexts.onUpdated.removeHandler(this.contextUpdated);
    this.connectionExecutionContexts.onRemoved.removeHandler(this.contextDeleted);
  }

  createNewEditor(
    editorId: string,
    dataSourceKey: string,
    name?: string,
    source?: string,
    script?: string,
    dataSourceState?: Record<string, any>,
    metadata?: Record<string, any>,
  ): ITabOptions<ISqlEditorTabState> | null {
    const order = this.getFreeEditorId();

    const handlerState = this.navigationTabsService.usesExplicitPersistence
      ? this.sqlEditorService.getScopedState(editorId, dataSourceKey, order, source, metadata)
      : this.sqlEditorService.getState(editorId, dataSourceKey, order, source, metadata);

    const datasource = this.sqlDataSourceService.create(handlerState, dataSourceKey, { name, script, dataSourceState });

    return {
      id: editorId,
      projectId: datasource.executionContext?.projectId ?? null,
      handlerId: sqlEditorTabHandlerKey,
      handlerState,
    };
  }

  createTabDataSource<TDataSource extends QueryDataSource>(
    tab: ITab<ISqlEditorTabState>,
    key: string,
    options?: ISqlDataSourceOptions,
  ): ISqlDataSource<TDataSource> | undefined {
    const state = tab.handlerState;
    const { editorId } = state;
    let dataSource: ISqlDataSource<TDataSource> | undefined;

    this.navigationTabsService.mutateTab(tab, current => {
      dataSource = this.sqlDataSourceService.create<TDataSource>(current.handlerState, key, options);
    });

    if (this.navigationTabsService.getTab(tab.id) === tab && tab.handlerState === state && this.sqlDataSourceService.get(editorId) === dataSource) {
      return dataSource;
    }

    return undefined;
  }

  attachToProject(tab: ITab<ISqlEditorTabState>, projectId: string | null): void {
    const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId);

    this.navigationTabsService.mutateTab(tab, current => {
      current.projectId = dataSource?.projectId ?? projectId;
    });
  }

  resetConnectionInfo(tab: ITab<ISqlEditorTabState>): void {
    const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId);

    dataSource?.setExecutionContext(undefined);
    this.attachToProject(tab, null);
  }

  getConnectionId(tab: ITab<ISqlEditorTabState>): IConnectionInfoParams | undefined {
    const context = this.sqlDataSourceService.getDataSourceSnapshot(tab.handlerState.editorId)?.executionContext;

    if (!context) {
      return undefined;
    }

    return createConnectionParam(context.projectId, context.connectionId);
  }

  private handleConnectionDelete(key: ResourceKeySimple<IConnectionInfoParams>) {
    const tabs = this.navigationTabsService.findTabs<ISqlEditorTabState>(
      isSQLEditorTab(tab => {
        const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId);

        return !!dataSource?.executionContext;
      }),
    );

    for (const tab of tabs) {
      const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId);
      const executionContext = dataSource?.executionContext;

      if (executionContext) {
        const contextConnection = createConnectionParam(executionContext.projectId, executionContext.connectionId);

        if (this.connectionInfoResource.isIntersect(key, contextConnection)) {
          this.resetConnectionInfo(tab);
        }
      }
    }
  }

  private getNavNode(tab: ITab<ISqlEditorTabState>) {
    const dataSource = this.sqlDataSourceService.getDataSourceSnapshot(tab.handlerState.editorId);
    const executionContext = dataSource?.executionContext;

    if (!executionContext) {
      return;
    }

    const { projectId, connectionId, defaultCatalog, defaultSchema } = executionContext;
    const connectionKey = createConnectionParam(projectId, connectionId);

    if (!this.connectionInfoResource.isConnected(connectionKey)) {
      return;
    }

    let catalogData: ICatalogData | undefined;
    let schema: NavNodeInfoFragment | undefined;

    if (defaultCatalog) {
      catalogData = this.connectionContainers.getCatalogData(connectionKey, defaultCatalog);

      if (catalogData && defaultSchema) {
        schema = catalogData.schemaList.find(schema => schema.name === defaultSchema);
      }
    } else if (defaultSchema) {
      schema = this.connectionContainers.getSchema(connectionKey, defaultSchema);
    }

    let nodeId = schema?.uri ?? catalogData?.catalog.uri;

    if (!nodeId) {
      const connection = this.connectionInfoResource.get(connectionKey);
      nodeId = connection?.nodePath ?? NodeManagerUtils.connectionIdToConnectionNodeId(projectId, connectionId);
    }

    const parents = this.navTreeResource.getNodeParents(nodeId);

    return {
      nodeId,
      path: parents,
    };
  }

  private handleExecutionContextUpdate(ids: readonly string[]) {
    const tabs = this.navigationTabsService.findTabs<ISqlEditorTabState>(
      isSQLEditorTab(tab => {
        const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId);

        return !!dataSource?.executionContext && ids.includes(dataSource.executionContext.id);
      }),
    );

    for (const tab of tabs) {
      const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId)!;
      const binding = this.sqlDataSourceService.getExecutionContext(dataSource);
      const session = this.connectionExecutionContexts.current;
      const discovered =
        binding && !binding.handle && session && binding.session === session
          ? this.connectionExecutionContextService.get(binding.id, session)
          : undefined;

      if (session && discovered) {
        this.sqlDataSourceService.bindExecutionContext(dataSource, session, discovered);
      }

      const handle = this.sqlDataSourceService.getExecutionContext(dataSource)?.handle;
      const executionContext = handle?.context;

      if (!handle || !executionContext || !isConnectionInfoParamEqual(executionContext, dataSource.executionContext!)) {
        const executionContext = dataSource.executionContext;

        if (executionContext) {
          const contextConnection = createConnectionParam(executionContext.projectId, executionContext.connectionId);

          if (!this.connectionInfoResource.has(contextConnection)) {
            this.resetConnectionInfo(tab);
          }
        }
      } else {
        this.applyExecutionContext(dataSource, handle, executionContext);
        this.attachToProject(tab, executionContext.projectId);
      }
    }
  }

  private handleExecutionContextDelete(ids: readonly string[]) {
    const tabs = this.navigationTabsService.findTabs<ISqlEditorTabState>(
      isSQLEditorTab(tab => {
        const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId);

        return !!dataSource?.executionContext;
      }),
    );

    for (const tab of tabs) {
      const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId)!;
      const executionContext = dataSource.executionContext;

      if (executionContext) {
        const contextConnection = createConnectionParam(executionContext.projectId, executionContext.connectionId);

        if (ids.includes(executionContext.id) && !this.connectionInfoResource.has(contextConnection)) {
          this.resetConnectionInfo(tab);
        }
      }
    }
  }

  private getFreeEditorId() {
    const ordered = this.sqlEditorTabs.map(tab => tab.handlerState.order);
    return findMinimalFree(ordered, 1);
  }

  private async handleTabRestore(tab: ITab<ISqlEditorTabState>): Promise<boolean> {
    const state = tab.handlerState;
    const { editorId } = state;

    if (!SQL_EDITOR_TAB_STATE_SCHEMA.safeParse(state).success) {
      await this.sqlDataSourceService.destroy(editorId, () => this.sqlEditorModelService.destroy(editorId));

      return false;
    }

    const dataSource = this.createTabDataSource(tab, state.datasourceKey);

    if (!dataSource) {
      return this.navigationTabsService.getTab(tab.id) === tab;
    }

    const currentSource = () => tab.handlerState === state && this.sqlDataSourceService.get(editorId) === dataSource;

    try {
      await this.connectionInfoResource.load(ConnectionInfoActiveProjectKey);
    } catch (error) {
      if (!currentSource()) {
        return true;
      }

      throw error;
    }

    return this.navigationTabsService.mutateTab(tab, current => {
      if (!currentSource()) {
        return;
      }

      const executionContext = dataSource.executionContext;

      if (executionContext) {
        const contextConnection = createConnectionParam(executionContext.projectId, executionContext.connectionId);

        if (!this.connectionInfoResource.has(contextConnection)) {
          this.resetConnectionInfo(current);
        }
      }

      // clean old results
      current.handlerState.currentTabId = '';
      current.handlerState.tabs = [];
      current.handlerState.resultGroups = [];
      current.handlerState.resultTabs = [];
      current.handlerState.statisticsTabs = [];
      current.handlerState.outputLogsTab = undefined;
    });
  }

  private getProjectId(tab: ITab<ISqlEditorTabState>): string | undefined {
    const dataSource = this.sqlDataSourceService.getDataSourceSnapshot(tab.handlerState.editorId);

    return dataSource?.projectId ?? undefined;
  }

  private getProjectSetState(tab: ITab<ISqlEditorTabState>): boolean {
    const dataSource = this.sqlDataSourceService.getDataSourceSnapshot(tab.handlerState.editorId);

    return !!dataSource?.hasFeature(ESqlDataSourceFeatures.setProject);
  }

  private getObjectLoader(tab: ITab<ISqlEditorTabState>) {
    const { editorId } = tab.handlerState;
    let releaseSource: (() => void) | undefined;
    const sourceChange = createAtom(
      'SQL connection loader source',
      () => {
        releaseSource = this.sqlDataSourceService.subscribeDataSource(editorId, () => sourceChange.reportChanged());
      },
      () => {
        releaseSource?.();
        releaseSource = undefined;
      },
    );

    const executionContextComputed = computed(() => {
      sourceChange.reportObserved();

      return tab.handlerState.editorId === editorId ? this.sqlDataSourceService.getDataSourceSnapshot(editorId)?.executionContext : undefined;
    });

    const connectionKeyComputed = computed(() => {
      const executionContext = executionContextComputed.get();

      if (!executionContext) {
        return null;
      }

      return createConnectionParam(executionContext.projectId, executionContext.connectionId);
    });

    return [
      this.connectionInfoResource.connectionLoader(() => connectionKeyComputed.get()),
      this.connectionExecutionContexts.loader(() => {
        const context = executionContextComputed.get();
        const contextId = getRealExecutionContextId(context?.id);

        return context && contextId ? { contextId, projectId: context.projectId, connectionId: context.connectionId } : null;
      }),
      this.connectionContainers.loader(() => {
        const key = connectionKeyComputed.get();

        return key ? { ...key, catalogId: executionContextComputed.get()?.defaultCatalog } : null;
      }),
    ];
  }

  private subscribeConnectionProvider(editorId: string, listener: () => void): () => void {
    const watchBinding = () => {
      const source = this.sqlDataSourceService.getDataSourceSnapshot(editorId);

      return (
        source &&
        this.sqlDataSourceService.subscribeExecutionContext(source, () => {
          if (this.sqlDataSourceService.getDataSourceSnapshot(editorId) === source) {
            listener();
          }
        })
      );
    };

    let releaseBinding = watchBinding();
    const releaseSource = this.sqlDataSourceService.subscribeDataSource(editorId, () => {
      releaseBinding?.();
      releaseBinding = watchBinding();
      listener();
    });

    return () => {
      releaseSource();
      releaseBinding?.();
    };
  }

  private getObjectCatalogId(tab: ITab<ISqlEditorTabState>) {
    const dataSource = this.sqlDataSourceService.getDataSourceSnapshot(tab.handlerState.editorId);
    const context = this.sqlDataSourceService.getExecutionContext(dataSource)?.handle?.context;

    return context?.defaultCatalog;
  }

  private getObjectSchemaId(tab: ITab<ISqlEditorTabState>) {
    const dataSource = this.sqlDataSourceService.getDataSourceSnapshot(tab.handlerState.editorId);
    const context = this.sqlDataSourceService.getExecutionContext(dataSource)?.handle?.context;

    return context?.defaultSchema;
  }

  private getExecutionContext(tab: ITab<ISqlEditorTabState>) {
    const dataSource = this.sqlDataSourceService.getDataSourceSnapshot(tab.handlerState.editorId);
    return dataSource?.executionContext;
  }

  private setProjectId(projectId: string | null, tab: ITab<ISqlEditorTabState>): boolean {
    const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId);

    dataSource?.setProject(projectId);
    this.attachToProject(tab, projectId);

    return true;
  }

  async setConnectionId(
    tab: ITab<ISqlEditorTabState>,
    connectionKey: IConnectionInfoParams | null,
    catalogId?: string,
    schemaId?: string,
  ): Promise<boolean> {
    const state = await this.sqlEditorService.setConnection(tab.handlerState, connectionKey, catalogId, schemaId);

    if (state) {
      this.attachToProject(tab, connectionKey?.projectId ?? null);
    }

    return state;
  }

  private async setObjectCatalogId(containerId: string, tab: ITab<ISqlEditorTabState>) {
    return await this.updateObjectSelection(tab, 'catalog', containerId);
  }

  private async setObjectSchemaId(containerId: string, tab: ITab<ISqlEditorTabState>) {
    return await this.updateObjectSelection(tab, 'schema', containerId);
  }

  private async updateObjectSelection(tab: ITab<ISqlEditorTabState>, kind: 'catalog' | 'schema', containerId: string): Promise<boolean> {
    const { editorId } = tab.handlerState;
    const dataSource = this.sqlDataSourceService.get(editorId);
    const binding = this.sqlDataSourceService.getExecutionContext(dataSource);
    const handle = binding?.handle;
    const current = handle?.context;

    if (!dataSource || !binding || !handle || !current) {
      return false;
    }

    try {
      const acknowledgement = await handle.update(
        kind === 'catalog' ? containerId : current.defaultCatalog,
        kind === 'schema' ? containerId : current.defaultSchema,
      );

      const accepted = handle.context;

      if (
        this.sqlDataSourceService.get(editorId) !== dataSource ||
        this.sqlDataSourceService.getExecutionContext(dataSource) !== binding ||
        !accepted ||
        accepted.defaultCatalog !== acknowledgement.defaultCatalog ||
        accepted.defaultSchema !== acknowledgement.defaultSchema
      ) {
        return false;
      }

      this.applyExecutionContext(dataSource, handle, accepted);

      return true;
    } catch (exception: any) {
      this.notificationService.logException(exception, `Failed to change SQL-editor ${kind}`);
      return false;
    }
  }

  private applyExecutionContext(dataSource: ISqlDataSource, handle: IConnectionExecutionContext, context: IConnectionExecutionContextInfo): void {
    if (dataSource.setExecutionContextFromHandle) {
      dataSource.setExecutionContextFromHandle(handle);
    } else {
      dataSource.setExecutionContext({ ...context });
    }
  }

  private syncDatasourceUpdate(data: ISQLDatasourceUpdateData) {
    const tab = this.sqlEditorTabs.find(tab => tab.handlerState.editorId === data.editorId);

    if (tab) {
      this.attachToProject(tab, data.datasource.projectId);
    }
  }

  private async disconnectHandler(
    data: IConnectionExecutorData,
    contexts: IExecutionContextProvider<IConnectionExecutorData>,
    isAttached: () => boolean = () => true,
  ): Promise<void> {
    if (data.state === 'before' && !isAttached()) {
      ExecutorInterrupter.interrupt(contexts);
      return;
    }

    const connectionsKey = resourceKeyList(data.connections);

    if (data.state === 'before') {
      for (const tab of this.sqlEditorTabs) {
        const dataSource = this.sqlDataSourceService.get(tab.handlerState.editorId);
        const executionContext = dataSource?.executionContext;

        if (!executionContext) {
          continue;
        }

        const connectionKey = createConnectionParam(executionContext.projectId, executionContext.connectionId);

        if (!this.connectionInfoResource.isIntersect(connectionsKey, connectionKey)) {
          continue;
        }

        const canDisconnect = await this.handleCanTabClose(tab, isAttached);

        if (!canDisconnect || !isAttached()) {
          ExecutorInterrupter.interrupt(contexts);
          return;
        }
      }
    }
  }

  private async handleCanTabClose(editorTab: ITab<ISqlEditorTabState>, isAttached: () => boolean = () => true): Promise<boolean> {
    const { editorId } = editorTab.handlerState;
    const dataSource = this.sqlDataSourceService.get(editorId);
    const canCloseTabs = await this.sqlResultTabsService.canCloseResultTabs(editorTab.handlerState);

    if (!isAttached() || !canCloseTabs || this.sqlDataSourceService.get(editorId) !== dataSource) {
      return false;
    }

    const contexts = await this.onCanClose.execute(editorTab);

    if (!isAttached() || ExecutorInterrupter.isInterrupted(contexts) || this.sqlDataSourceService.get(editorId) !== dataSource) {
      return false;
    }

    if (dataSource?.isSaved === false && !dataSource?.isReadonly()) {
      const { status, result } = await this.commonDialogService.open(ConfirmationDialog, {
        title: 'plugin_sql_editor_navigation_tab_data_source_save_confirmation_title',
        subTitle: dataSource.name ?? undefined,
        message: 'plugin_sql_editor_navigation_tab_data_source_save_confirmation_message',
        confirmActionText: 'ui_yes',
        showExtraAction: true,
      });

      if (!isAttached() || this.sqlDataSourceService.get(editorId) !== dataSource) {
        return false;
      }

      if (status === DialogueStateResult.Rejected) {
        if (result?.isExtraAction) {
          await dataSource.reset();
        } else {
          return false;
        }
      } else {
        await dataSource.save();
      }
    }

    if (!isAttached() || this.sqlDataSourceService.get(editorId) !== dataSource) {
      return false;
    }

    const canDestroyDatasource = await this.sqlDataSourceService.canDestroy(editorId);

    return isAttached() && canDestroyDatasource && this.sqlDataSourceService.get(editorId) === dataSource;
  }

  private async handleTabUnload(editorTab: ITab<ISqlEditorTabState>) {
    const state = editorTab.handlerState;
    const { editorId } = state;
    const closing = this.closingTabs.get(editorTab);

    await (closing ?? this.sqlDataSourceService.unload(editorId, () => this.sqlEditorModelService.unload(editorId)));

    this.disposeCapturedResults(editorTab, state);
  }

  private handleTabCloseSilent(editorTab: ITab<ISqlEditorTabState>): void {
    if (this.closingTabs.has(editorTab)) {
      return;
    }

    const state = editorTab.handlerState;
    void this.closeTab(editorTab, 'silent')
      .finally(() => this.disposeCapturedResults(editorTab, state))
      .catch(exception => this.notificationService.logException(exception));
  }

  private disposeCapturedResults(tab: ITab<ISqlEditorTabState>, state: ISqlEditorTabState): void {
    const mutate = bindSqlEditorTabMutation(this.navigationTabsService, tab, state);

    if (!mutate(current => this.sqlResultTabsService.removeResultTabs(current))) {
      const live = this.navigationTabsService.getTab(tab.id);

      if (!live || live === tab || live.handlerState !== state) {
        this.sqlResultTabsService.removeResultTabs(state);
      }
    }
  }

  private handleTabClose(editorTab: ITab<ISqlEditorTabState>): Promise<void> {
    return this.closeTab(editorTab, 'normal');
  }

  private closeTab(editorTab: ITab<ISqlEditorTabState>, mode: 'normal' | 'silent'): Promise<void> {
    const closing = this.closingTabs.get(editorTab);

    if (closing) {
      return closing;
    }

    const { editorId } = editorTab.handlerState;
    const dataSource = this.sqlDataSourceService.get(editorId);
    const handle = this.sqlDataSourceService.getExecutionContext(dataSource)?.handle;
    const method = mode === 'silent' ? 'destroySilent' : 'destroy';

    if (dataSource) {
      this.sqlEditorService.closeConnectionIntent(dataSource);
    }

    let releasedBeforeTeardown = false;
    const pending = this.sqlDataSourceService[method](editorId, async () => {
      await this.sqlEditorModelService[method](editorId);

      if (
        handle &&
        !this.sqlDataSourceService.dataSources.some(
          ([, source]) => source !== dataSource && this.sqlDataSourceService.getExecutionContext(source)?.handle === handle,
        )
      ) {
        releasedBeforeTeardown = true;
        await this.sqlEditorService.destroyUnboundContext(handle, dataSource);
      }
    })
      .finally(async () => {
        if (handle && !releasedBeforeTeardown) {
          await this.sqlEditorService.destroyUnboundContext(handle);
        }
      })
      .catch((error: unknown) => {
        this.closingTabs.delete(editorTab);
        throw error;
      });

    this.closingTabs.set(editorTab, pending);

    return pending;
  }
}

function findMinimalFree(array: number[], base: number): number {
  return array.sort((a, b) => b - a).reduceRight((prev, cur) => (prev === cur ? prev + 1 : prev), base);
}
