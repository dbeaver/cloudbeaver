/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { injectable } from '@cloudbeaver/core-di';
import { type IScreen, ScreenService } from '@cloudbeaver/core-routing';
import {
  type SqlDataSourceAccess,
  type SqlEditorModelAccess,
  type SqlEditorServiceAccess,
  type SqlQueryServiceAccess,
  SqlQueryServiceContext,
} from '@cloudbeaver/plugin-sql-editor';

import type { ISqlEditorScreenParams } from './ISqlEditorScreenParams.js';
import { SqlEditorScreen } from './SqlEditorScreen.js';
import { SqlEditorScreenSettingsService } from '../SqlEditorScreenSettingsService.js';

@injectable(() => [ScreenService, SqlEditorScreenSettingsService])
export class SqlEditorScreenService {
  readonly screen: IScreen<ISqlEditorScreenParams>;
  constructor(
    private readonly screenService: ScreenService,
    sqlEditorScreenSettingsService: SqlEditorScreenSettingsService,
    models?: SqlEditorModelAccess,
    dataSources?: SqlDataSourceAccess,
    editorService?: SqlEditorServiceAccess,
    queryService?: SqlQueryServiceAccess,
  ) {
    this.screen = {
      name: 'sql-editor',
      routes: [{ name: 'sql-editor', path: '/sql-editor/:contextId' }],
      component:
        models || dataSources || editorService || queryService
          ? params =>
              createElement(
                SqlQueryServiceContext,
                { value: queryService },
                createElement(SqlEditorScreen, { ...params, models, dataSources, editorService }),
              )
          : SqlEditorScreen,
      canDeActivate() {
        return sqlEditorScreenSettingsService.enabled;
      },
    };
  }

  createURL(params: ISqlEditorScreenParams): string {
    return this.screenService.buildUrl(this.screen.name, params);
  }

  navigate(params: ISqlEditorScreenParams): void {
    this.screenService.navigate(this.screen.name, params);
  }
}
