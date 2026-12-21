/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { registerKeyBindingHandler } from '@cloudbeaver/core-view';

import { DataViewerTabService } from './DataViewerTabService.js';
import { ResultSetTableFooterMenuService } from './ResultSet/ResultSetTableFooterMenuService.js';
import { TableFooterMenuService } from './TableViewer/TableFooter/TableFooterMenu/TableFooterMenuService.js';

@injectable(() => [DataViewerTabService, TableFooterMenuService, ResultSetTableFooterMenuService])
export class DataViewerBootstrap extends Bootstrap {
  constructor(
    private readonly dataViewerTabService: DataViewerTabService,
    private readonly tableFooterMenuService: TableFooterMenuService,
    private readonly resultSetTableFooterMenuService: ResultSetTableFooterMenuService,
  ) {
    super();
  }

  override register(): void | Promise<void> {
    this.registerWithApplicationRegistration();
  }

  registerWithApplicationRegistration(registration?: ApplicationRegistration): void {
    this.dataViewerTabService.registerTabHandler();
    this.dataViewerTabService.register(registration);
    this.tableFooterMenuService.register(registration ? binding => registerKeyBindingHandler(registration, binding) : undefined);
    this.resultSetTableFooterMenuService.register();
  }
}
