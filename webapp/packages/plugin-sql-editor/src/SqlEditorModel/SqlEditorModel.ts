/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Disposable, injectable } from '@cloudbeaver/core-di';
import type { ISqlEditorModel } from './ISqlEditorModel.js';
import { SqlDataSourceService } from '../SqlDataSource/SqlDataSourceService.js';
import type { QueryDataSource } from '../QueryDataSource.js';
import type { ISetScriptData, ISqlDataSource, ISqlEditorCursor } from '../SqlDataSource/ISqlDataSource.js';
import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { SQLParser, type IQueryInfo, type ISQLScriptSegment } from '../SQLParser.js';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import { ESqlDataSourceFeatures } from '../SqlDataSource/ESqlDataSourceFeatures.js';
import { SqlEditorService } from '../SqlEditorService.js';
import { NotificationService } from '@cloudbeaver/core-events';
import { memoizeLast } from '@dbeaver/js-helpers';
import { SqlEditorSettingsService } from '../SqlEditorSettingsService.js';

const ZERO_CURSOR: ISqlEditorCursor = { anchor: 0, head: 0 };
const PARSE_DELAY = 2000;

@injectable(() => [SqlDataSourceService, SqlEditorService, NotificationService, SqlEditorSettingsService])
export class SqlEditorModel<TDataSource extends QueryDataSource> extends Disposable implements ISqlEditorModel<TDataSource> {
  state: ISqlEditorTabState | null;
  get cursor(): ISqlEditorCursor {
    return this.dataSource?.cursor ?? ZERO_CURSOR;
  }
  get cursorSegment(): ISQLScriptSegment | undefined {
    const { anchor, head } = this.cursor;
    const from = Math.min(anchor, head);
    const to = Math.max(anchor, head);

    return this.parser.getSegment(from, to);
  }
  get dataSource(): ISqlDataSource<TDataSource> | undefined {
    if (this.state) {
      return this.sqlDataSourceService.get(this.state.editorId);
    }

    return undefined;
  }
  readonly parser: SQLParser;

  readonly onUpdate: SyncExecutor;

  private parserFn: (script: string, projectId: string, connectionId: string, delimiterMode: string) => Promise<IQueryInfo[]>;
  private getSqlQueryAtPos: (projectId: string, connectionId: string, script: string, position: number, delimiterMode: string) => Promise<IQueryInfo>;
  private dataSourceSubscription?: () => void;
  private scriptBinding?: { dataSource: ISqlDataSource<TDataSource>; release: () => void };
  private parseTimer?: ReturnType<typeof setTimeout>;
  private disposed = false;

  constructor(
    private readonly sqlDataSourceService: SqlDataSourceService,
    private readonly sqlEditorService: SqlEditorService,
    private readonly notificationService: NotificationService,
    private readonly sqlEditorSettingsService: SqlEditorSettingsService,
  ) {
    super();
    this.state = null;
    this.parser = new SQLParser();
    this.onUpdate = new SyncExecutor();
    this.parserFn = (script, projectId, connectionId) =>
      this.sqlEditorService.parseSQLScript(projectId, connectionId, script).then(({ queries }) => queries);

    this.getSqlQueryAtPos = memoizeLast(this.sqlEditorService.parseSQLQuery.bind(this.sqlEditorService));
  }

  setState(state: ISqlEditorTabState | null): void {
    if (this.disposed) {
      return;
    }

    const editorId = state?.editorId;
    const previousEditorId = this.state?.editorId;
    this.state = state;

    if (editorId !== previousEditorId) {
      this.dataSourceSubscription?.();
      this.dataSourceSubscription =
        editorId === undefined
          ? undefined
          : this.sqlDataSourceService.subscribeDataSource(editorId, () => {
              if (!this.disposed && this.state?.editorId === editorId) {
                try {
                  this.rebindScript();
                } catch (error) {
                  console.error(error);
                }
              }
            });
    }

    if (!this.rebindScript()) {
      this.onUpdate.execute();
    }
  }

  async getResolvedSegment(): Promise<ISQLScriptSegment | undefined> {
    const projectId = this.dataSource?.executionContext?.projectId;
    const connectionId = this.dataSource?.executionContext?.connectionId;

    for (let attempts = 0; attempts < 5; attempts++) {
      const currentScript = this.parser.actualScript;

      // TODO: we updating parser scripts
      //       script may be changed this will lead to temporary wrong segments offsets
      await this.updateParserScripts();

      if (currentScript !== this.parser.actualScript) {
        continue;
      }

      if (!projectId || !connectionId || this.cursor.anchor !== this.cursor.head) {
        return this.getQuery();
      }

      const result = await this.getSqlQueryAtPos(
        projectId,
        connectionId,
        currentScript,
        this.cursor.anchor,
        this.sqlEditorSettingsService.blankLineDelimiter,
      );

      if (currentScript !== this.parser.actualScript) {
        continue;
      }

      if (result.end === 0 && result.start === 0) {
        return this.cursorSegment;
      }

      return this.parser.getSegment(result.start, result.end);
    }

    return undefined;
  }

  private async updateParserScripts() {
    if (this.disposed) {
      return;
    }

    const binding = this.scriptBinding;
    const projectId = this.dataSource?.executionContext?.projectId;
    const connectionId = this.dataSource?.executionContext?.connectionId;
    const script = this.parser.actualScript;

    if (!projectId || !connectionId || !script || !this.dataSource?.hasFeature(ESqlDataSourceFeatures.script)) {
      this.parser.parse(() => []);
      this.onUpdate.execute();

      return;
    }

    try {
      await this.parser.parse(this.parserFn, projectId, connectionId, this.sqlEditorSettingsService.blankLineDelimiter);

      if (!this.disposed && this.scriptBinding === binding) {
        this.onUpdate.execute();
      }
    } catch (exception: any) {
      this.notificationService.logException(exception, 'Failed to parse SQL script');
      throw exception;
    }
  }

  private getQuery(): ISQLScriptSegment | undefined {
    const query = this.cursorSegment;

    if (!query) {
      return undefined;
    }

    query.query = query.query.trim();

    return query;
  }

  private rebindScript(): boolean {
    const dataSource = this.dataSource;

    if (this.scriptBinding?.dataSource === dataSource) {
      return false;
    }

    this.scriptBinding?.release();
    this.scriptBinding = undefined;

    if (dataSource) {
      const handleScript = ({ script }: ISetScriptData) => {
        if (this.scriptBinding === binding && this.dataSource === dataSource) {
          this.syncScript(script);
        }
      };

      const binding = { dataSource, release: () => dataSource.onSetScript.removeHandler(handleScript) };
      this.scriptBinding = binding;

      dataSource.onSetScript.addHandler(handleScript);
    }

    this.syncScript(dataSource?.script || '');

    return true;
  }

  private syncScript(script: string): void {
    this.parser.setScript(script);
    clearTimeout(this.parseTimer);
    this.parseTimer = setTimeout(() => {
      this.parseTimer = undefined;
      void this.updateParserScripts().catch(() => {});
    }, PARSE_DELAY);

    this.onUpdate.execute();
  }

  protected override dispose(): void {
    this.disposed = true;
    this.dataSourceSubscription?.();
    this.dataSourceSubscription = undefined;
    this.scriptBinding?.release();
    this.scriptBinding = undefined;
    clearTimeout(this.parseTimer);
    this.parseTimer = undefined;
  }
}
