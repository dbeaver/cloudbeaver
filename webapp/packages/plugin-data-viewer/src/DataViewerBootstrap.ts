/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, inject } from '@cloudbeaver/core-di';

import { DataViewerTabService } from './DataViewerTabService.js';
import { ResultSetTableFooterMenuService } from './ResultSet/ResultSetTableFooterMenuService.js';
import { TableFooterMenuService } from './TableViewer/TableFooter/TableFooterMenu/TableFooterMenuService.js';

export class DataViewerBootstrap extends Bootstrap {
  private readonly dataViewerTabService = inject(DataViewerTabService);
  private readonly tableFooterMenuService = inject(TableFooterMenuService);
  private readonly resultSetTableFooterMenuService = inject(ResultSetTableFooterMenuService);

  override register(): void | Promise<void> {
    this.dataViewerTabService.registerTabHandler();
    this.dataViewerTabService.register();
    this.tableFooterMenuService.register();
    this.resultSetTableFooterMenuService.register();
  }
}
