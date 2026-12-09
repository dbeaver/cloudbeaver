/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { action, makeObservable } from 'mobx';

import { PlaceholderContainer } from '@cloudbeaver/core-blocks';
import { SyncExecutor } from '@cloudbeaver/core-executor';

import type { ISqlEditorResultTab, ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { type OutputLogsService, SqlOutputLogControls } from './OutputLogs/OutputLogsService.js';
import { SqlQueryResults, type SqlQueryResultService } from './SqlQueryResultService.js';
import { SqlQueries, type SqlQueryService } from './SqlQueryService.js';

export interface ISqlResultPanelProps {
  state: ISqlEditorTabState;
  tabId: string;
}

export class SqlResultTabsService {
  readonly onResultTabClose: SyncExecutor<{ state: ISqlEditorTabState; tabId: string }>;
  readonly resultPanels: PlaceholderContainer<ISqlResultPanelProps>;

  constructor(
    private readonly sqlQueryService: SqlQueryService,
    private readonly sqlQueryResultService: SqlQueryResultService,
    private readonly outputLogsService: OutputLogsService,
  ) {
    this.onResultTabClose = new SyncExecutor();
    this.resultPanels = new PlaceholderContainer();

    makeObservable(this, {
      removeResultTabs: action,
    });
  }

  getResultTabs(state: ISqlEditorTabState) {
    return state.resultTabs;
  }

  async canCloseResultTab(state: ISqlEditorTabState, tabId: string): Promise<boolean> {
    const tab = state.tabs.find(tab => tab.id === tabId);

    if (tab) {
      return await this.sqlQueryResultService.canCloseResultTab(state, tab.id);
    }

    return true;
  }

  selectResultTab(state: ISqlEditorTabState, resultId: string): void {
    state.currentTabId = resultId;
  }

  removeResultTab(state: ISqlEditorTabState, tabId: string): void {
    const tab = state.tabs.find(tab => tab.id === tabId);

    if (tab) {
      this.removeTab(state, tab);
    } else {
      console.warn(`Unable to remove tab. Tab with id="${tabId}" was not found`);
    }
  }

  async canCloseResultTabs(state: ISqlEditorTabState): Promise<boolean> {
    for (const tab of state.tabs) {
      const canClose = await this.sqlQueryResultService.canCloseResultTab(state, tab.id);

      if (!canClose) {
        return false;
      }
    }

    return true;
  }

  removeResultTabs(state: ISqlEditorTabState, excludedTabIds?: string[]): void {
    const tabs = state.tabs.slice();

    for (const tab of tabs) {
      if (excludedTabIds?.includes(tab.id)) {
        continue;
      }

      this.removeTab(state, tab);
    }
  }

  private removeTab(state: ISqlEditorTabState, tab: ISqlEditorResultTab) {
    state.tabs.splice(state.tabs.indexOf(tab), 1);

    this.sqlQueryService.removeStatisticsTab(state, tab.id);
    this.sqlQueryResultService.removeResultTab(state, tab.id);
    this.outputLogsService.removeOutputLogsTab(state, tab.id);
    this.onResultTabClose.execute({ state, tabId: tab.id });

    if (state.currentTabId === tab.id) {
      if (state.tabs.length > 0) {
        state.currentTabId = state.tabs[0]!.id;
      } else {
        state.currentTabId = '';
      }
    }
  }
}

export class SqlResultTabRegistry extends Context.Service<SqlResultTabRegistry, { readonly service: Effect.Effect<SqlResultTabsService> }>()(
  '@cloudbeaver/plugin-sql-editor/SqlResultTabRegistry',
) {
  static readonly layer = Layer.effect(
    SqlResultTabRegistry,
    Effect.gen(function* makeSqlResultTabRegistry() {
      const queries = yield* SqlQueries;
      const results = yield* SqlQueryResults;
      const logs = yield* SqlOutputLogControls;
      const service = yield* Effect.cached(
        Effect.gen(function* makeSqlResultTabsService() {
          const queryService = yield* queries.service;
          const outputLogs = yield* logs.service;

          return new SqlResultTabsService(queryService, results, outputLogs);
        }),
      );

      return SqlResultTabRegistry.of({ service });
    }),
  );
}
