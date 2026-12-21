/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, type IReactionDisposer, observable } from 'mobx';
import { useEffect } from 'react';

import { useSessionDialogs, ConfirmationDialog, getComputed, useObservableRef } from '@cloudbeaver/core-blocks';
import {
  ConnectionExecutionContextService,
  cachedConnection,
  captureConnectionRead,
  createConnectionParam,
  useConnectionDialectValue,
} from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { SqlCompletionProposal, SqlScriptInfoFragment } from '@cloudbeaver/core-sdk';
import { createLastPromiseGetter, type LastPromiseGetter } from '@cloudbeaver/core-utils';

import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { ESqlDataSourceFeatures } from '../SqlDataSource/ESqlDataSourceFeatures.js';
import type { ISqlDataSource, ISqlEditorCursor } from '../SqlDataSource/ISqlDataSource.js';
import { useScopedSqlDataSource } from '../SqlDataSource/useSqlDataSource.js';
import { SqlDialectInfoService } from '../SqlDialectInfoService.js';
import { type ISQLScriptSegment } from '../SQLParser.js';
import { OUTPUT_LOGS_TAB_ID } from '../SqlResultTabs/OutputLogs/OUTPUT_LOGS_TAB_ID.js';
import { type SqlQueryServiceAccess, useScopedSqlQueryService } from '../SqlResultTabs/SqlQueryServiceContext.js';
import { canMutateSqlResultTabs, mutateSqlResultTabs, type SqlResultTabMutation } from '../SqlResultTabs/SqlResultTabMutation.js';
import { SqlResultTabsService } from '../SqlResultTabs/SqlResultTabsService.js';
import type { ISQLEditorData } from './ISQLEditorData.js';
import { SqlEditorSettingsService } from '../SqlEditorSettingsService.js';
import type { SqlEditorModelAccess } from '../SqlEditorModel/SqlEditorModelService.js';
import { useSqlEditorModel } from '../SqlEditorModel/useSqlEditorModel.js';
import { SqlEditorPermissionService } from '../SqlEditorPermissionService.js';

import type { SqlEditorModeDraft } from './SqlEditorModeDraft.js';
import { type SqlEditorServiceAccess, useScopedSqlEditorService } from './SqlEditorServiceContext.js';

interface ISQLEditorDataPrivate extends ISQLEditorData {
  readonly observedDataSource: ISqlDataSource | undefined;
  readonly modeDraft: SqlEditorModeDraft;
  readonly session: EffectSession | null;
  readonly sqlDialectInfoService: SqlDialectInfoService;
  readonly connectionExecutionContextService: ConnectionExecutionContextService;
  readonly sqlQueryService: SqlQueryServiceAccess;
  readonly sqlEditorService: SqlEditorServiceAccess;
  readonly sqlEditorSettingsService: SqlEditorSettingsService;
  readonly commonDialogService: Pick<CommonDialogService, 'open'>;
  readonly sqlResultTabsService: SqlResultTabsService;
  readonly sqlEditorPermissionService: SqlEditorPermissionService;
  readonly mutateResultTabs: SqlResultTabMutation | undefined;
  readonly getLastAutocomplete: LastPromiseGetter<SqlCompletionProposal[]>;
  readonly parseScript: LastPromiseGetter<SqlScriptInfoFragment>;

  readonlyState: boolean;
  executingScript: boolean;
  readonly readonlyActivityListeners: Set<() => void>;
  currentDialect: ISQLEditorData['dialect'];
  readonly scriptDelimiterListeners: Set<() => void>;
  setReadonlyActivity(activity: 'readonlyState' | 'executingScript', active: boolean): void;
  state: ISqlEditorTabState;
  reactionDisposer: IReactionDisposer | null;
  hintsLimitIsMet: boolean;
}

const MAX_HINTS_LIMIT = 200;

export function useSqlEditor(
  state: ISqlEditorTabState,
  models: SqlEditorModelAccess,
  modeDraft: SqlEditorModeDraft,
  mutateResultTabs?: SqlResultTabMutation,
): ISQLEditorData {
  const session = useEffectSession();
  const connectionExecutionContextService = useService(ConnectionExecutionContextService);
  const sqlQueryService = useScopedSqlQueryService();
  const sqlDialectInfoService = useService(SqlDialectInfoService);
  const sqlEditorService = useScopedSqlEditorService();
  const sqlResultTabsService = useService(SqlResultTabsService);
  const commonDialogService = useSessionDialogs();
  const sqlEditorSettingsService = useService(SqlEditorSettingsService);
  const model = useSqlEditorModel(state, models);
  const sqlEditorPermissionService = useService(SqlEditorPermissionService);
  const dataSource = useScopedSqlDataSource(state.editorId);

  const key = getComputed(() => {
    const executionContext = dataSource?.executionContext;

    if (executionContext) {
      const context = connectionExecutionContextService.get(executionContext.id)?.context;

      if (context) {
        return createConnectionParam(context.projectId, context.connectionId);
      }
    }

    return null;
  });

  const dialect = useConnectionDialectValue(key);

  const data = useObservableRef<ISQLEditorDataPrivate>(
    () => ({
      currentDialect: undefined,
      scriptDelimiterListeners: new Set(),

      get dialect(): ISQLEditorData['dialect'] {
        return this.currentDialect;
      },

      set dialect(next: ISQLEditorData['dialect']) {
        const previousDelimiter = this.currentDialect?.scriptDelimiter;
        this.currentDialect = next;

        if (previousDelimiter === next?.scriptDelimiter) {
          return;
        }

        for (const listener of [...this.scriptDelimiterListeners]) {
          if (this.scriptDelimiterListeners.has(listener)) {
            try {
              listener();
            } catch (error) {
              console.error(error);
            }
          }
        }
      },

      subscribeScriptDelimiter(listener): () => void {
        const subscription = () => listener();
        const listeners = this.scriptDelimiterListeners;
        listeners.add(subscription);

        return () => listeners.delete(subscription);
      },

      get dataSource(): ISqlDataSource | undefined {
        const observed = this.observedDataSource;
        const current = this.model.dataSource;

        return observed === current ? observed : current;
      },

      get readonly(): boolean {
        return this.executingScript || this.readonlyState || !!this.dataSource?.isReadonly() || !this.editing;
      },

      get editing(): boolean {
        return this.dataSource?.isEditing() ?? false;
      },

      get isScriptEmpty(): boolean {
        return this.value === '';
      },

      get isDisabled(): boolean {
        const { dataSource } = this;

        if (!dataSource?.executionContext || !dataSource.isLoaded()) {
          return true;
        }

        const context = this.connectionExecutionContextService.get(dataSource.executionContext.id);

        return this.executingScript || context?.executing || false;
      },

      get isIncomingChanges(): boolean {
        return this.dataSource?.isIncomingChanges ?? false;
      },

      get value(): string {
        return this.dataSource?.script ?? '';
      },

      get incomingValue(): string | undefined {
        return this.dataSource?.incomingScript;
      },

      onExecute: new SyncExecutor(),
      onSegmentExecute: new SyncExecutor(),

      readonlyState: false,
      executingScript: false,
      readonlyActivityListeners: new Set(),
      reactionDisposer: null,
      hintsLimitIsMet: false,

      subscribeReadonlyActivity(listener): () => void {
        const subscription = () => listener();
        const listeners = this.readonlyActivityListeners;
        listeners.add(subscription);

        return () => listeners.delete(subscription);
      },

      setReadonlyActivity(activity, active): void {
        if (this[activity] === active) {
          return;
        }

        this[activity] = active;

        for (const listener of [...this.readonlyActivityListeners]) {
          if (this.readonlyActivityListeners.has(listener)) {
            try {
              listener();
            } catch (error) {
              console.error(error);
            }
          }
        }
      },

      isExecutionAllowed(): boolean {
        const executionContext = this.model.dataSource?.executionContext;

        if (!executionContext) {
          return false;
        }

        const key = createConnectionParam(executionContext.projectId, executionContext.connectionId);

        return (
          !!this.model.dataSource?.hasFeature(ESqlDataSourceFeatures.executable) && this.sqlEditorPermissionService.isScriptExecutionEnabled(key)
        );
      },

      setCursor(begin: number, end = begin): void {
        this.model.dataSource?.setCursor(begin, end);
      },

      getLastAutocomplete: createLastPromiseGetter(),

      async getHintProposals(this: ISQLEditorDataPrivate, position, simple) {
        const source = this.model.dataSource;
        const executionContext = source?.executionContext;

        if (!executionContext) {
          return [];
        }

        const connectionKey = createConnectionParam(executionContext.projectId, executionContext.connectionId);

        const session = this.session;
        const connection = cachedConnection(session, connectionKey);

        if (!session?.active || !connection?.connected) {
          return [];
        }

        const admitted = captureConnectionRead(session, connectionKey);
        const value = this.value;
        const contextId = executionContext.id;

        if (!admitted()) {
          return [];
        }

        const hints = await this.sqlEditorService.getAutocomplete(
          executionContext.projectId,
          executionContext.connectionId,
          executionContext.id,
          value,
          position,
          MAX_HINTS_LIMIT,
          simple,
        );

        if (
          this.session !== session ||
          !admitted() ||
          this.value !== value ||
          this.model.dataSource !== source ||
          source.executionContext?.id !== contextId ||
          source.executionContext.projectId !== connectionKey.projectId ||
          source.executionContext.connectionId !== connectionKey.connectionId
        ) {
          return [];
        }

        this.hintsLimitIsMet = hints.length >= MAX_HINTS_LIMIT;

        return hints;
      },

      async formatScript(): Promise<void> {
        const { session } = this;
        const source = this.model.dataSource;
        const execution = source?.executionContext;
        const value = this.value;

        if (this.isDisabled || this.isScriptEmpty || !session?.active || !execution) {
          return;
        }

        const { id, projectId, connectionId } = execution;
        const isCurrent = () => {
          const current = this.model.dataSource?.executionContext;

          return (
            session.active &&
            this.model.dataSource === source &&
            this.value === value &&
            current?.id === id &&
            current.projectId === projectId &&
            current.connectionId === connectionId
          );
        };

        const script = await this.model.getResolvedSegment();

        if (!script || !isCurrent()) {
          return;
        }

        this.onExecute.execute(true);

        try {
          this.setReadonlyActivity('readonlyState', true);
          const formatted = await this.sqlDialectInfoService.formatScript(execution, script.query);

          if (!isCurrent()) {
            return;
          }

          const cursorAnchor = this.model.cursor.anchor;
          this.setScript(this.value.substring(0, script.begin) + formatted + this.value.substring(script.end), 'format', {
            anchor: cursorAnchor,
            head: cursorAnchor,
          });
        } finally {
          this.setReadonlyActivity('readonlyState', false);
        }
      },

      async executeQuery(inNewTab = false): Promise<void> {
        const { state, model, mutateResultTabs } = this;
        const dataSource = model.dataSource;
        const executionContext = dataSource?.executionContext;
        const isQuery = dataSource?.hasFeature(ESqlDataSourceFeatures.query);

        if (!isQuery || !this.isExecutionAllowed()) {
          return;
        }

        const isCurrent = () =>
          this.state === state &&
          this.model === model &&
          model.dataSource === dataSource &&
          dataSource?.executionContext === executionContext &&
          this.mutateResultTabs === mutateResultTabs;

        try {
          if (!canMutateSqlResultTabs(mutateResultTabs)) {
            return;
          }

          const segment = await model.getResolvedSegment();

          if (!isCurrent() || !canMutateSqlResultTabs(mutateResultTabs)) {
            return;
          }

          await this.executeQueryAction(segment, async query => {
            if (isCurrent()) {
              await this.sqlQueryService.executeEditorQuery(state, query.query, inNewTab, mutateResultTabs);
            }
          });
        } catch {}
      },

      async executeScript(): Promise<void> {
        if (!this.isExecutionAllowed() || this.isDisabled || this.isScriptEmpty) {
          return;
        }

        const { state: editorState, model, mutateResultTabs } = this;
        const dataSource = model.dataSource;
        const isCurrent = () =>
          this.state === editorState && this.model === model && model.dataSource === dataSource && this.mutateResultTabs === mutateResultTabs;

        const processableTabs = editorState.tabs.filter(tab => tab.id !== OUTPUT_LOGS_TAB_ID);

        if (processableTabs.length > 0) {
          const { status, result } = await this.commonDialogService.open(ConfirmationDialog, {
            title: 'sql_editor_close_result_tabs_dialog_title',
            message: `Do you want to close ${processableTabs.length} tabs before executing script?`,
            confirmActionText: 'ui_yes',
            showExtraAction: true,
          });

          if (!isCurrent()) {
            return;
          }

          if (status === DialogueStateResult.Resolved) {
            const canClose = await this.sqlResultTabsService.canCloseResultTabs(editorState);

            if (!canClose || !isCurrent()) {
              return;
            }

            const removed = mutateSqlResultTabs(editorState, mutateResultTabs, current => {
              this.sqlResultTabsService.removeResultTabs(current, [OUTPUT_LOGS_TAB_ID]);
            });

            if (!removed || !isCurrent()) {
              return;
            }
          } else if (!result?.isExtraAction) {
            return;
          }
        }

        this.onExecute.execute(true);

        try {
          this.setReadonlyActivity('executingScript', true);

          await model.getResolvedSegment();

          if (!isCurrent()) {
            return;
          }

          const cursor = model.cursor;
          const hasSelection = cursor.anchor !== cursor.head;

          let queries = model.parser.scripts;

          // Returns queries that are in range of [from, to]. If query is partially in range, it will be clamped to the range.
          // Selection sele[ct 1; select 2;] will produce [ct 1, select 2] queries.
          if (hasSelection) {
            const from = Math.min(cursor.anchor, cursor.head);
            const to = Math.max(cursor.anchor, cursor.head);
            const rangeQueries = model.parser.getQueriesInRange(from, to);

            queries = rangeQueries.map(script => {
              const clampedBegin = Math.max(script.begin, from);
              const clampedEnd = Math.min(script.end, to);

              if (clampedBegin === script.begin && clampedEnd === script.end) {
                return script;
              }

              return {
                query: script.query.substring(clampedBegin - script.begin, clampedEnd - script.begin),
                begin: clampedBegin,
                end: clampedEnd,
              };
            });
          }

          await this.sqlQueryService.executeQueries(
            editorState,
            queries.map(query => query.query),
            {
              mutateResultTabs,
              onQueryExecutionStart: (query, index) => {
                const segment = queries[index]!;
                this.onSegmentExecute.execute({ segment, type: 'start' });
              },
              onQueryExecuted: (query, index, success) => {
                const segment = queries[index]!;
                this.onSegmentExecute.execute({ segment, type: 'end' });

                if (!success) {
                  this.onSegmentExecute.execute({ segment, type: 'error' });
                }
              },
            },
          );
        } finally {
          this.setReadonlyActivity('executingScript', false);
        }
      },

      setScript(query: string, source?: string, cursor?: ISqlEditorCursor): void {
        this.model.dataSource?.setScript(query, source, cursor);
      },

      async executeQueryAction<T>(
        segment: ISQLScriptSegment | undefined,
        action: (query: ISQLScriptSegment) => Promise<T>,
        passEmpty?: boolean,
        passDisabled?: boolean,
      ): Promise<T | undefined> {
        if (!segment || segment.end === segment.begin || (this.isDisabled && !passDisabled) || (!passEmpty && this.isScriptEmpty)) {
          return;
        }

        this.onExecute.execute(true);

        const id = setTimeout(() => this.onSegmentExecute.execute({ segment, type: 'start' }), 250);

        try {
          const result = await action(segment);
          clearTimeout(id);
          this.onSegmentExecute.execute({ segment, type: 'end' });

          return result;
        } catch (exception: any) {
          clearTimeout(id);
          this.onSegmentExecute.execute({ segment, type: 'end' });
          this.onSegmentExecute.execute({ segment, type: 'error' });
          throw exception;
        }
      },
      setModeId(tabId: string): void {
        this.modeDraft.select(tabId);
      },
    }),
    {
      getHintProposals: action.bound,
      formatScript: action.bound,
      executeQuery: action.bound,
      executeScript: action.bound,
      observedDataSource: observable.ref,
      state: observable.ref,
      model: observable.ref,
      currentDialect: observable.ref,
      hintsLimitIsMet: observable.ref,
      readonlyState: observable,
      executingScript: observable,
      setReadonlyActivity: action,
      sqlEditorSettingsService: observable.ref,
    },
    {
      session,
      state,
      modeDraft,
      mutateResultTabs,
      model,
      observedDataSource: dataSource,
      dialect,
      connectionExecutionContextService,
      sqlQueryService,
      sqlDialectInfoService,
      sqlEditorService,
      sqlResultTabsService,
      commonDialogService,
      sqlEditorSettingsService,
      sqlEditorPermissionService,
    },
  );

  useEffect(() => {
    if (!dataSource) {
      return;
    }

    const executor = dataSource.onDatabaseModelUpdate;
    const updateDatabaseModels = () => {
      if (data.state === state && data.model === model && data.mutateResultTabs === mutateResultTabs && dataSource.databaseModels.length) {
        sqlQueryService.initDatabaseDataModels(state, mutateResultTabs, dataSource);
      }
    };

    executor.addHandler(updateDatabaseModels);

    return () => executor.removeHandler(updateDatabaseModels);
  }, [data, dataSource, model, mutateResultTabs, sqlQueryService, state]);

  return data;
}
