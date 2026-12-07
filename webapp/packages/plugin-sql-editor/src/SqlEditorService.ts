/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable, runInAction } from 'mobx';

import {
  type Connection,
  ConnectionExecutionContexts,
  ConnectionExecutionContextService,
  ConnectionInfoResource,
  ConnectionsManagerService,
  createConnectionParam,
  getRealExecutionContextId,
  type IConnectionExecutionContext,
  type IConnectionExecutionContextInfo,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { FEATURE_GIT_ID, ServerConfigResource } from '@cloudbeaver/core-root';
import { GraphQLService, type SqlCompletionProposal, type SqlScriptInfoFragment } from '@cloudbeaver/core-sdk';

import { getSqlEditorName } from './getSqlEditorName.js';
import type { ISqlEditorTabState } from './ISqlEditorTabState.js';
import { ESqlDataSourceFeatures } from './SqlDataSource/ESqlDataSourceFeatures.js';
import type { ISqlDataSource } from './SqlDataSource/ISqlDataSource.js';
import { SqlDataSourceService } from './SqlDataSource/SqlDataSourceService.js';
import { SqlEditorSettingsService } from './SqlEditorSettingsService.js';
import { SqlQueryService } from './SqlResultTabs/SqlQueryService.js';
import { type ISqlEditorConnectionSelection, sqlQueryExecutionContext } from './SqlResultTabs/sqlQueryExecutionContext.js';

export type SQLProposal = SqlCompletionProposal;

export interface ISqlEditorActiveQueryUpdateData {
  editorId: string;
  update: {
    query: string;
    type: 'replace' | 'append' | 'prepend';
  };
}

interface IConnectionIntent {
  pending?: boolean;
  closed?: boolean;
}

@injectable(() => [
  GraphQLService,
  ConnectionsManagerService,
  NotificationService,
  ConnectionExecutionContextService,
  ConnectionExecutionContexts,
  ConnectionInfoResource,
  SqlDataSourceService,
  SqlEditorSettingsService,
  ServerConfigResource,
  SqlQueryService,
])
export class SqlEditorService {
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
  private readonly destroyingContexts = new WeakMap<IConnectionExecutionContext, Promise<void>>();
  private readonly connectionIntents = new WeakMap<ISqlDataSource, IConnectionIntent>();

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly notificationService: NotificationService,
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
    private readonly connectionExecutionContexts: ConnectionExecutionContexts,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly sqlDataSourceService: SqlDataSourceService,
    private readonly sqlEditorSettingsService: SqlEditorSettingsService,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly sqlQueryService: SqlQueryService,
  ) {
    this.updateActiveQuery = new Executor();

    this.sqlQueryService.onQueryExecution.addContextCreator(sqlQueryExecutionContext, (_, editorState) => ({
      selection: this.captureConnectionSelection(editorState),
    }));

    this.sqlQueryService.onQueryExecution.addHandler(async (editorState, context) => {
      const execution = context.getContext(sqlQueryExecutionContext);
      const handle = await this.initEditorConnection(editorState, execution.selection);
      const selection = execution.selection;

      if (handle && selection) {
        const { dataSource, isCurrentIntent } = selection;
        const live = handle.context;
        const binding = this.sqlDataSourceService.getExecutionContext(dataSource);
        const selected = dataSource.executionContext;

        if (live && selected && binding?.handle === handle && isCurrentIntent() && !this.destroyingContexts.has(handle)) {
          const info = { ...live };
          const selectedInfo = { ...selected };

          execution.handle = handle;
          execution.isCurrent = () =>
            isCurrentIntent() &&
            !this.destroyingContexts.has(handle) &&
            this.sqlDataSourceService.getExecutionContext(dataSource) === binding &&
            sameSelection(dataSource.executionContext, selectedInfo) &&
            sameSelection(handle.context, info);
        }
      }
    });
  }

  getState(editorId: string, datasourceKey: string, order: number, source?: string, metadata?: Record<string, any>): ISqlEditorTabState {
    return observable(this.createDraft(editorId, datasourceKey, order, source, metadata));
  }

  getScopedState(editorId: string, datasourceKey: string, order: number, source?: string, metadata?: Record<string, any>): ISqlEditorTabState {
    return { ...this.createDraft(editorId, datasourceKey, order, source, metadata), currentTabId: undefined };
  }

  private createDraft(editorId: string, datasourceKey: string, order: number, source?: string, metadata?: Record<string, any>): ISqlEditorTabState {
    return {
      editorId,
      datasourceKey,
      source,
      order,
      metadata,
      tabs: [],
      resultGroups: [],
      resultTabs: [],
      statisticsTabs: [],
      outputLogsTab: undefined,
      currentModeId: undefined,
      modeState: [],
    };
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

  async resetExecutionContext(state: ISqlEditorTabState): Promise<void> {
    const dataSource = this.sqlDataSourceService.get(state.editorId);

    if (dataSource && !this.connectionIntents.get(dataSource)?.closed) {
      this.connectionIntents.set(dataSource, {});
      await this.clearExecutionContext(dataSource);
    }
  }

  async setConnection(
    state: ISqlEditorTabState,
    connectionKey: IConnectionInfoParams | null,
    catalogId?: string,
    schemaId?: string,
  ): Promise<boolean> {
    const dataSource = this.sqlDataSourceService.get(state.editorId);

    if (!dataSource) {
      return connectionKey === null;
    }

    if (this.connectionIntents.get(dataSource)?.closed) {
      return false;
    }

    const intent = { pending: true };
    this.connectionIntents.set(dataSource, intent);

    const isCurrent = () => this.connectionIntents.get(dataSource) === intent && this.sqlDataSourceService.get(state.editorId) === dataSource;

    try {
      if (!connectionKey) {
        await this.clearExecutionContext(dataSource);
        return isCurrent();
      }

      const session = this.connectionExecutionContexts.current;

      if (!session) {
        return false;
      }

      const selected = dataSource.executionContext;
      const selection = selected && { ...selected };
      const previousContext = this.sqlDataSourceService.getExecutionContext(dataSource)?.handle;
      const executionContext = await this.initContext(connectionKey, catalogId, schemaId);

      if (!executionContext) {
        return false;
      }

      try {
        const info = executionContext.context;

        if (
          !info ||
          !isCurrent() ||
          this.connectionExecutionContexts.current !== session ||
          !sameSelection(dataSource.executionContext, selection) ||
          this.sqlDataSourceService.getExecutionContext(dataSource)?.handle !== previousContext ||
          this.destroyingContexts.has(executionContext)
        ) {
          return false;
        }

        const bound = runInAction(() => {
          this.selectExecutionHandle(dataSource, executionContext, info);

          const bound = isCurrent() && this.sqlDataSourceService.bindExecutionContext(dataSource, session, executionContext);
          intent.pending = false;

          return bound;
        });

        if (!bound) {
          return false;
        }

        if (previousContext && previousContext !== executionContext) {
          await this.destroyUnboundContext(previousContext);
        }
      } finally {
        await this.destroyUnboundContext(executionContext);
      }

      return isCurrent() && this.connectionExecutionContexts.current === session;
    } catch (exception: any) {
      this.notificationService.logException(exception, 'Failed to change SQL-editor connection');
      return false;
    } finally {
      intent.pending = false;
    }
  }

  initEditorConnection(
    state: ISqlEditorTabState,
    selection: ISqlEditorConnectionSelection | null = this.captureConnectionSelection(state),
  ): Promise<IConnectionExecutionContext | undefined> {
    return this.sqlDataSourceService.executeAction(
      state.editorId,
      async dataSource => {
        if (!selection || dataSource !== selection.dataSource || !selection.isCurrent()) {
          return undefined;
        }

        const { id, projectId, connectionId, defaultCatalog, defaultSchema } = selection.info;
        const { binding, session, isCurrent } = selection;
        const contextId = getRealExecutionContextId(id);

        if (binding?.handle?.context && binding.session === session) {
          return binding.handle;
        }

        if (contextId && !binding?.handle && (!binding?.session || binding.session === session)) {
          await this.connectionExecutionContexts.load({ projectId, connectionId, contextId });

          if (!selection.isCurrentIntent()) {
            return undefined;
          }

          const restored = this.connectionExecutionContextService.get(contextId, session);
          const discovered = this.sqlDataSourceService.getExecutionContext(dataSource);
          const info = restored?.context;

          if (
            restored &&
            info?.id === contextId &&
            info.projectId === projectId &&
            info.connectionId === connectionId &&
            discovered?.handle === restored &&
            discovered.session === session &&
            !this.destroyingContexts.has(restored) &&
            sameSelection(dataSource.executionContext, info)
          ) {
            return restored;
          }

          if (!isCurrent()) {
            return undefined;
          }

          if (restored && !this.destroyingContexts.has(restored) && this.sqlDataSourceService.bindExecutionContext(dataSource, session, restored)) {
            return restored;
          }
        }

        const context = await this.initContext(createConnectionParam(projectId, connectionId), defaultCatalog, defaultSchema);

        if (!context) {
          return undefined;
        }

        if (!isCurrent() || this.destroyingContexts.has(context)) {
          await this.destroyUnboundContext(context);
          return undefined;
        }

        const info = context.context;

        if (!info) {
          await this.resetExecutionContext(state);
          return undefined;
        }

        const bound = runInAction(() => {
          this.selectExecutionHandle(dataSource, context, info);
          return selection.isCurrentIntent() && this.sqlDataSourceService.bindExecutionContext(dataSource, session, context);
        });

        if (bound) {
          return context;
        }

        await this.destroyUnboundContext(context);

        return undefined;
      },
      () => {
        console.error('executeEditorQuery executionContext is not provided');
      },
    );
  }

  private selectExecutionHandle(dataSource: ISqlDataSource, handle: IConnectionExecutionContext, info: IConnectionExecutionContextInfo): void {
    if (dataSource.setExecutionContextFromHandle) {
      dataSource.setExecutionContextFromHandle(handle);
    } else {
      dataSource.setExecutionContext({ ...info });
    }
  }

  async canDestroy(state: ISqlEditorTabState): Promise<boolean> {
    return await this.sqlDataSourceService.canDestroy(state.editorId);
  }

  async destroy(state: ISqlEditorTabState): Promise<void> {
    const dataSource = this.sqlDataSourceService.get(state.editorId);

    if (dataSource) {
      this.closeConnectionIntent(dataSource);
    }

    await this.sqlDataSourceService.destroy(state.editorId);
  }

  async initContext(connectionKey: IConnectionInfoParams, catalogId?: string, schemaId?: string): Promise<IConnectionExecutionContext | null> {
    const session = this.connectionExecutionContexts.current;

    if (!session) {
      return null;
    }

    const connection = await this.connectionsManagerService.requireConnection(connectionKey);

    if (!connection || !session.active) {
      return null;
    }

    try {
      return await this.connectionExecutionContextService.create(connectionKey, catalogId, schemaId, session);
    } catch (exception: any) {
      this.notificationService.logException(exception, `Failed to create context for ${connection.name} connection`);
      return null;
    }
  }

  async destroyContext(context: IConnectionExecutionContextInfo | IConnectionExecutionContext): Promise<void> {
    let executionContext: IConnectionExecutionContext | undefined;

    if ('destroy' in context) {
      executionContext = context;
    } else {
      for (const [, dataSource] of this.sqlDataSourceService.dataSources) {
        if (dataSource.executionContext === context && !this.connectionIntents.get(dataSource)?.closed) {
          this.connectionIntents.set(dataSource, {});
        }
      }

      executionContext = this.sqlDataSourceService.findExecutionContext(context);
    }

    const info = executionContext?.context;

    if (!executionContext || !info) {
      return;
    }

    let pending = this.destroyingContexts.get(executionContext);

    if (!pending) {
      pending = executionContext
        .destroy()
        .catch(exception => this.notificationService.logException(exception, `Failed to destroy SQL-context ${info.id}`, '', true))
        .finally(() => this.destroyingContexts.delete(executionContext));

      this.destroyingContexts.set(executionContext, pending);
    }

    await pending;
  }

  private captureConnectionSelection(state: ISqlEditorTabState): ISqlEditorConnectionSelection | null {
    const dataSource = this.sqlDataSourceService.get(state.editorId);
    const selected = dataSource?.executionContext;
    const session = this.connectionExecutionContexts.current;

    if (!dataSource || !selected || !session) {
      return null;
    }

    const intent = this.connectionIntents.get(dataSource);
    const binding = this.sqlDataSourceService.getExecutionContext(dataSource);

    if (intent?.pending || intent?.closed || (binding?.handle && this.destroyingContexts.has(binding.handle))) {
      return null;
    }

    const info = { ...selected };
    const isCurrentIntent = () =>
      this.connectionIntents.get(dataSource) === intent &&
      this.connectionExecutionContexts.current === session &&
      this.sqlDataSourceService.get(state.editorId) === dataSource;

    return {
      dataSource,
      info,
      session,
      binding,
      isCurrentIntent,
      isCurrent: () =>
        isCurrentIntent() &&
        sameSelection(dataSource.executionContext, info) &&
        this.sqlDataSourceService.getExecutionContext(dataSource) === binding &&
        (!binding?.handle || !this.destroyingContexts.has(binding.handle)),
    };
  }

  closeConnectionIntent(dataSource: ISqlDataSource): void {
    this.connectionIntents.set(dataSource, { closed: true });
  }

  private async clearExecutionContext(dataSource: ISqlDataSource): Promise<void> {
    if (dataSource.executionContext) {
      const handle = this.sqlDataSourceService.getExecutionContext(dataSource)?.handle;
      dataSource.setExecutionContext(undefined);

      if (handle) {
        await this.destroyUnboundContext(handle);
      }
    }
  }

  async destroyUnboundContext(handle: IConnectionExecutionContext, retiringSource?: ISqlDataSource): Promise<void> {
    if (
      !this.sqlDataSourceService.dataSources.some(
        ([, dataSource]) => dataSource !== retiringSource && this.sqlDataSourceService.getExecutionContext(dataSource)?.handle === handle,
      )
    ) {
      await this.destroyContext(handle);
    }
  }
}

function sameSelection(a: IConnectionExecutionContextInfo | undefined, b: IConnectionExecutionContextInfo | undefined): boolean {
  return (
    a?.id === b?.id &&
    a?.projectId === b?.projectId &&
    a?.connectionId === b?.connectionId &&
    a?.defaultCatalog === b?.defaultCatalog &&
    a?.defaultSchema === b?.defaultSchema
  );
}
