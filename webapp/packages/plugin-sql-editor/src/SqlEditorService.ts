/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';
import { observable } from 'mobx';

import {
  type Connection,
  ConnectionExecutionContextProjectKey,
  type ConnectionExecutionContextResource,
  ConnectionExecutionContexts,
  type ConnectionExecutionContextService,
  ConnectionInfo,
  type ConnectionInfoResource,
  ConnectionManagement,
  type ConnectionsManagerService,
  createConnectionParam,
  ExecutionContextCache,
  type IConnectionExecutionContext,
  type IConnectionExecutionContextInfo,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';
import { Notifications, type NotificationService } from '@cloudbeaver/core-events';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import { FEATURE_GIT_ID, type ServerConfigResource, ServerConfiguration } from '@cloudbeaver/core-root';
import { type GraphQLService, GraphQLTransport, type SqlCompletionProposal, type SqlScriptInfoFragment } from '@cloudbeaver/core-sdk';

import { getSqlEditorName } from './getSqlEditorName.js';
import type { ISqlEditorTabState } from './ISqlEditorTabState.js';
import { ESqlDataSourceFeatures } from './SqlDataSource/ESqlDataSourceFeatures.js';
import { SqlDataSources, type SqlDataSourceService } from './SqlDataSource/SqlDataSourceService.js';
import { SqlEditorPreferences, type SqlEditorSettingsService } from './SqlEditorSettingsService.js';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { SqlQueries, type SqlQueryService } from './SqlResultTabs/SqlQueryService.js';

export type SQLProposal = SqlCompletionProposal;

export interface ISqlEditorActiveQueryUpdateData {
  editorId: string;
  update: {
    query: string;
    type: 'replace' | 'append' | 'prepend';
  };
}

export class SqlEditorService {
  static readonly acquire = Effect.gen(function* acquireSqlEditor() {
    const graphQL = yield* GraphQLTransport;
    const connectionInfo = yield* ConnectionInfo;
    const connectionManagement = yield* ConnectionManagement;
    const dataSources = yield* SqlDataSources;
    const preferences = yield* SqlEditorPreferences;
    const config = yield* ServerConfiguration;
    const notifications = yield* Notifications;
    const executionContexts = yield* ConnectionExecutionContexts;
    const executionContextCache = yield* ExecutionContextCache;
    const queries = yield* SqlQueries;
    const scope = yield* Effect.scope;

    // Keep query listener registration at first use.
    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeSqlEditorService() {
          const connectionsManager = yield* connectionManagement.service;
          const queryService = yield* queries.service;
          const notificationService = yield* notifications.service;
          const executionContextService = yield* executionContexts.service;
          const executionContextResource = yield* executionContextCache.resource;
          const connections = yield* connectionInfo.resource;
          const settings = yield* preferences.service;

          return new SqlEditorService(
            graphQL,
            connectionsManager,
            notificationService,
            executionContextService,
            executionContextResource,
            connections,
            dataSources,
            settings,
            config,
            queryService,
          );
        }),
        editor => Effect.sync(() => editor.sqlQueryService.onQueryExecution.removeHandler(editor.onQueryExecution)),
      ).pipe(Effect.provideService(Scope.Scope, scope)),
    );
  });

  get autoSave(): boolean {
    return this.sqlEditorSettingsService.autoSave && !this.serverConfigResource.isFeatureEnabled(FEATURE_GIT_ID, true);
  }

  get insertTableAlias() {
    return this.sqlEditorSettingsService.insertTableAlias;
  }

  /**
   * This executor implemented in the useActiveQuery hook.
   * It will work only when editor is mounted in the dom.
   */
  readonly updateActiveQuery: IExecutor<ISqlEditorActiveQueryUpdateData>;
  private readonly onQueryExecution = (editorState: ISqlEditorTabState) => this.initEditorConnection(editorState);

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly notificationService: NotificationService,
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
    private readonly connectionExecutionContextResource: ConnectionExecutionContextResource,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly sqlDataSourceService: SqlDataSourceService,
    private readonly sqlEditorSettingsService: SqlEditorSettingsService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly sqlQueryService: SqlQueryService,
  ) {
    this.updateActiveQuery = new Executor();

    this.sqlQueryService.onQueryExecution.addHandler(this.onQueryExecution);
  }

  getState(editorId: string, datasourceKey: string, order: number, source?: string, metadata?: Record<string, any>): ISqlEditorTabState {
    return observable({
      editorId,
      datasourceKey,
      source,
      order,
      metadata,
      tabs: observable([]),
      resultGroups: observable([]),
      resultTabs: observable([]),
      statisticsTabs: observable([]),
      outputLogsTab: undefined,
      currentModeId: undefined,
      modeState: observable([]),
    });
  }

  async parseSQLScript(projectId: string, connectionId: string, script: string): Promise<SqlScriptInfoFragment> {
    const result = await this.graphQLService.sdk.parseSQLScript({
      projectId,
      connectionId,
      script,
    });

    return result.scriptInfo;
  }

  async parseSQLQuery(projectId: string, connectionId: string, script: string, position: number) {
    const result = await this.graphQLService.sdk.parseSQLQuery({
      projectId,
      connectionId,
      script,
      position,
    });

    return result.queryInfo;
  }

  async getAutocomplete(
    projectId: string,
    connectionId: string,
    contextId: string,
    query: string,
    cursor: number,
    maxResults?: number,
    simple?: boolean,
  ): Promise<SQLProposal[]> {
    const { proposals } = await this.graphQLService.sdk.querySqlCompletionProposals({
      projectId,
      connectionId,
      contextId,
      query,
      position: cursor,
      maxResults,
      simple,
    });

    return proposals as SQLProposal[];
  }

  getName(tabState: ISqlEditorTabState): string {
    const dataSource = this.sqlDataSourceService.get(tabState.editorId);
    const executionContext = dataSource?.executionContext;
    let connection: Connection | undefined;

    if (executionContext) {
      connection = this.connectionInfoResource.get(createConnectionParam(executionContext.projectId, executionContext.connectionId));
    }

    return getSqlEditorName(tabState, dataSource, connection);
  }

  setName(name: string, state: ISqlEditorTabState) {
    const dataSource = this.sqlDataSourceService.get(state.editorId);

    if (dataSource && dataSource.hasFeature(ESqlDataSourceFeatures.setName)) {
      dataSource.setName(name);
    }
  }

  setScript(script: string, state: ISqlEditorTabState) {
    const dataSource = this.sqlDataSourceService.get(state.editorId);

    dataSource!.setScript(script);
  }

  async resetExecutionContext(state: ISqlEditorTabState) {
    const dataSource = this.sqlDataSourceService.get(state.editorId);

    if (dataSource?.executionContext) {
      await this.destroyContext(dataSource.executionContext);

      dataSource.setExecutionContext(undefined);
    }
  }

  async setConnection(
    state: ISqlEditorTabState,
    connectionKey: IConnectionInfoParams | null,
    catalogId?: string,
    schemaId?: string,
  ): Promise<boolean> {
    try {
      if (!connectionKey) {
        await this.resetExecutionContext(state);
        return true;
      }

      const executionContext = await this.initContext(connectionKey, catalogId, schemaId);
      const dataSource = this.sqlDataSourceService.get(state.editorId);

      if (!executionContext?.context || !dataSource) {
        return false;
      }

      const previousContext = dataSource.executionContext;
      dataSource.setExecutionContext({ ...executionContext.context });

      if (previousContext) {
        await this.destroyContext(previousContext);
      }

      return true;
    } catch (exception: any) {
      this.notificationService.logException(exception, 'Failed to change SQL-editor connection');
      return false;
    }
  }

  initEditorConnection(state: ISqlEditorTabState): Promise<IConnectionExecutionContext | undefined> {
    return this.sqlDataSourceService.executeAction(
      state.editorId,
      async dataSource => {
        const executionContext = dataSource?.executionContext;

        if (!executionContext) {
          console.error('executeEditorQuery executionContext is not provided');
          return;
        }

        await this.connectionExecutionContextResource.load(ConnectionExecutionContextProjectKey(executionContext.projectId));

        if (this.connectionExecutionContextResource.has(executionContext.id)) {
          return this.connectionExecutionContextService.get(executionContext.id);
        }

        const context = await this.initContext(
          createConnectionParam(executionContext.projectId, executionContext.connectionId),
          executionContext.defaultCatalog,
          executionContext.defaultSchema,
        );

        if (!context) {
          return;
        }

        if (!context?.context) {
          await this.resetExecutionContext(state);
          return;
        }

        dataSource.setExecutionContext({ ...context.context });

        return context;
      },
      () => {
        console.error('executeEditorQuery executionContext is not provided');
      },
    );
  }

  async canDestroy(state: ISqlEditorTabState): Promise<boolean> {
    return await this.sqlDataSourceService.canDestroy(state.editorId);
  }

  async destroy(state: ISqlEditorTabState): Promise<void> {
    await this.sqlDataSourceService.destroy(state.editorId);
  }

  async initContext(connectionKey: IConnectionInfoParams, catalogId?: string, schemaId?: string): Promise<IConnectionExecutionContext | null> {
    const connection = await this.connectionsManagerService.requireConnection(connectionKey);

    if (!connection) {
      return null;
    }

    try {
      return await this.connectionExecutionContextService.create(connectionKey, catalogId, schemaId);
    } catch (exception: any) {
      this.notificationService.logException(exception, `Failed to create context for ${connection.name} connection`);
      return null;
    }
  }

  async destroyContext(contextInfo: IConnectionExecutionContextInfo) {
    await this.connectionExecutionContextResource.load(CachedMapAllKey);

    const executionContext = this.connectionExecutionContextService.get(contextInfo.id);

    if (executionContext) {
      try {
        await executionContext.destroy();
      } catch (exception: any) {
        this.notificationService.logException(exception, `Failed to destroy SQL-context ${executionContext.context?.id}`, '', true);
      }
    }
  }
}

export class SqlEditorOperations extends Context.Service<SqlEditorOperations, { readonly service: Effect.Effect<SqlEditorService> }>()(
  '@cloudbeaver/plugin-sql-editor/SqlEditorOperations',
) {
  static readonly layer = Layer.effect(
    SqlEditorOperations,
    Effect.map(SqlEditorService.acquire, service => SqlEditorOperations.of({ service })),
  );
}
