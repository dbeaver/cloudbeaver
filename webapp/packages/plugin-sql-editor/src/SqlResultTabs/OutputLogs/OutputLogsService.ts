/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserDataService } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';

import type { ISqlEditorTabState } from '../../ISqlEditorTabState.js';
import type { ISqlDataSource } from '../../SqlDataSource/ISqlDataSource.js';
import { type ISqlDataSourceExecutionContext, SqlDataSourceService } from '../../SqlDataSource/SqlDataSourceService.js';
import { OUTPUT_LOG_TYPES } from './IOutputLogTypes.js';
import { OUTPUT_LOGS_TAB_ID } from './OUTPUT_LOGS_TAB_ID.js';
import { OutputLogsHistory } from './OutputLogsHistory.js';
import type { IOutputLog } from './SessionOutputLogs.js';

const OUTPUT_LOGS_KEY = 'output_logs';

interface ISettings {
  wrapMode: boolean;
}

@injectable(() => [SqlDataSourceService, UserDataService, OutputLogsHistory])
export class OutputLogsService {
  get settings(): ISettings {
    return this.userDataService.getUserData(OUTPUT_LOGS_KEY, getOutputLogsDefaultSettings);
  }

  constructor(
    private readonly sqlDataSourceService: SqlDataSourceService,
    private readonly userDataService: UserDataService,
    private readonly outputLogsHistory: OutputLogsHistory,
  ) {}

  showOutputLogs(editorState: ISqlEditorTabState): void {
    this.createOutputLogsTab(editorState);
    editorState.currentTabId = OUTPUT_LOGS_TAB_ID;
  }

  removeOutputLogsTab(state: ISqlEditorTabState, tabId: string): void {
    if (tabId === OUTPUT_LOGS_TAB_ID) {
      state.outputLogsTab = undefined;
    }
  }

  toggleWrapMode(): void {
    this.settings.wrapMode = !this.settings.wrapMode;
  }

  private createOutputLogsTab(state: ISqlEditorTabState) {
    const order = Math.max(0, ...state.tabs.map(tab => tab.order + 1));

    if (state.tabs.find(tab => tab.id === OUTPUT_LOGS_TAB_ID)) {
      return;
    }

    const tab = {
      id: OUTPUT_LOGS_TAB_ID,
      name: 'Output',
      icon: '/icons/sql_output_logs.svg',
      order,
    };

    state.outputLogsTab = { ...tab, selectedLogTypes: [...OUTPUT_LOG_TYPES] };
    state.tabs.push({ ...tab });
  }

  getOutputLogs(events: readonly IOutputLog[], editorState: ISqlEditorTabState, session?: EffectSession | null): IOutputLog[] {
    return this.filterOutputLogs(events, this.sqlDataSourceService.get(editorState.editorId), session);
  }

  filterOutputLogs(events: readonly IOutputLog[], dataSource: ISqlDataSource | undefined, session?: EffectSession | null): IOutputLog[] {
    return this.filterOutputLogsByContext(events, this.sqlDataSourceService.getExecutionContext(dataSource), session);
  }

  filterOutputLogsByContext(
    events: readonly IOutputLog[],
    context: ISqlDataSourceExecutionContext | undefined,
    session?: EffectSession | null,
  ): IOutputLog[] {
    return context && this.outputLogsHistory.isContextCurrent(context, session) ? events.filter(event => event.contextId === context.id) : [];
  }

  clearOutputLogs(state: ISqlEditorTabState): void {
    const context = this.sqlDataSourceService.getExecutionContext(this.sqlDataSourceService.get(state.editorId));

    if (context) {
      this.outputLogsHistory.clear(context);
    }
  }
}

function getOutputLogsDefaultSettings(): ISettings {
  return {
    wrapMode: true,
  };
}
