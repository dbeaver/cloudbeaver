/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import { ConnectionExecutionContextService } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import type { ITask } from '@cloudbeaver/core-executor';
import { AsyncTaskInfoService } from '@cloudbeaver/core-root';
import { GraphQLService, type SqlExecutionPlan } from '@cloudbeaver/core-sdk';
import { MetadataMap, uuid } from '@cloudbeaver/core-utils';
import {
  type ISqlEditorResultTab,
  type ISqlEditorTabState,
  mutateSqlResultTabs,
  SqlDataSourceService,
  type SqlResultTabMutation,
} from '@cloudbeaver/plugin-sql-editor';

import type { IExecutionPlanTab } from './IExecutionPlanTab.js';

export interface IExecutionPlanData {
  tab: IExecutionPlanTab;
  editorId: string;
  task: ITask<SqlExecutionPlan>;
  executionPlan: SqlExecutionPlan | null;
  localState: MetadataMap<string, any>;
  currentViewId: string | null;
  selectedNode: string | null;
}

@injectable(() => [GraphQLService, NotificationService, AsyncTaskInfoService, ConnectionExecutionContextService, SqlDataSourceService])
export class SqlExecutionPlanService {
  data: Map<string, IExecutionPlanData>;

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly notificationService: NotificationService,
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
    private readonly connectionExecutionContextService: ConnectionExecutionContextService,
    private readonly sqlDataSourceService: SqlDataSourceService,
  ) {
    this.data = new Map();

    makeObservable(this, {
      data: observable,
    });
  }

  has(tabId: string): boolean {
    return this.data.has(tabId);
  }

  async executeExecutionPlan(editorState: ISqlEditorTabState, query: string, mutate?: SqlResultTabMutation): Promise<void> {
    let execution: ReturnType<SqlExecutionPlanService['startExecutionPlan']>;

    mutateSqlResultTabs(editorState, mutate, current => {
      execution = this.startExecutionPlan(current, query);
    });

    if (!execution) {
      return;
    }

    const { row, task } = execution;
    const tabId = row.id;

    try {
      const executionPlan = await task;
      let published = false;

      mutateSqlResultTabs(editorState, mutate, current => {
        const data = this.data.get(tabId);

        if (data?.task === task && current.tabs.includes(row)) {
          this.data.set(tabId, { ...data, executionPlan });
          published = true;
        }
      });

      if (!published && this.data.get(tabId)?.task === task) {
        this.data.delete(tabId);
      }
    } catch (exception: any) {
      const cancelled = task.cancelled;
      const message = cancelled ? 'Execution plan process has been canceled' : undefined;
      this.notificationService.logException(exception, 'Execution plan Error', message);

      try {
        mutateSqlResultTabs(editorState, mutate, current => {
          const index = current.tabs.indexOf(row);

          if (index !== -1 && this.data.get(tabId)?.task === task) {
            current.tabs.splice(index, 1);
            this.removeTask(tabId, task);
            current.currentTabId = current.tabs[0]?.id ?? '';
          }
        });
      } finally {
        this.removeTask(tabId, task);
      }

      if (!cancelled) {
        throw exception;
      }
    }
  }

  removeExecutionPlanTab(state: ISqlEditorTabState, tabId: string): void {
    const data = this.data.get(tabId);

    if (data) {
      this.removeTask(tabId, data.task);
    }
  }

  private removeTask(tabId: string, task: ITask<SqlExecutionPlan>): void {
    if (this.data.get(tabId)?.task === task) {
      task.cancel();

      if (this.data.get(tabId)?.task === task) {
        this.data.delete(tabId);
      }
    }
  }

  private startExecutionPlan(editorState: ISqlEditorTabState, query: string) {
    const dataSource = this.sqlDataSourceService.get(editorState.editorId);
    const contextInfo = dataSource?.executionContext;

    const executionContext = contextInfo && this.connectionExecutionContextService.get(contextInfo.id);

    if (!contextInfo || !executionContext) {
      console.error('executeExecutionPlan executionContext is not provided');
      return;
    }

    const asyncTask = this.asyncTaskInfoService.create(async () => {
      const { taskInfo } = await this.graphQLService.sdk.asyncSqlExplainExecutionPlan({
        projectId: contextInfo.projectId,
        connectionId: contextInfo.connectionId,
        contextId: contextInfo.id,
        query,
        configuration: {},
      });

      return taskInfo;
    });

    let task: ITask<SqlExecutionPlan>;

    try {
      task = executionContext.run(
        async () => {
          const info = await this.asyncTaskInfoService.run(asyncTask);
          const { result } = await this.graphQLService.sdk.getSqlExecutionPlanResult({ taskId: info.id });

          return result;
        },
        () => this.asyncTaskInfoService.cancel(asyncTask.id),
        () => this.asyncTaskInfoService.remove(asyncTask.id),
      );
    } catch (error) {
      this.asyncTaskInfoService.releaseSettled(asyncTask);
      throw error;
    }

    const row = this.createExecutionPlanTab(editorState, query, task);
    editorState.currentTabId = row.id;

    return { row, task };
  }

  private createExecutionPlanTab(state: ISqlEditorTabState, query: string, task: ITask<SqlExecutionPlan>): ISqlEditorResultTab {
    const id = uuid();
    const order = Math.max(0, ...state.tabs.map(tab => tab.order + 1));
    const editorTabs = [...this.data.values()].filter(data => data.editorId === state.editorId);
    const nameOrder = Math.max(1, ...editorTabs.map(data => data.tab.order + 1));

    const tab: IExecutionPlanTab = {
      tabId: id,
      order: nameOrder,
      query,
    };

    this.data.set(id, {
      tab,
      editorId: state.editorId,
      task,
      executionPlan: null,
      localState: new MetadataMap(),
      currentViewId: null,
      selectedNode: null,
    });

    state.tabs.push({
      id,
      name: `Execution plan - ${nameOrder}`,
      icon: 'execution-plan-tab',
      order,
    });

    return state.tabs.find(row => row.id === id)!;
  }
}
