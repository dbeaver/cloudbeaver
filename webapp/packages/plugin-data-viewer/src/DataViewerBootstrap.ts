/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Bootstrap } from '@cloudbeaver/core-di';

import { DataViewerTabs, type DataViewerTabService } from './DataViewerTabService.js';
import { ResultSetFooterMenu, type ResultSetTableFooterMenuService } from './ResultSet/ResultSetTableFooterMenuService.js';
import { DataViewerFooterMenu, type TableFooterMenuService } from './TableViewer/TableFooter/TableFooterMenu/TableFooterMenuService.js';

export class DataViewerBootstrap extends Bootstrap {
  constructor(
    private readonly dataViewerTabService: DataViewerTabService,
    private readonly tableFooterMenuService: TableFooterMenuService,
    private readonly resultSetTableFooterMenuService: ResultSetTableFooterMenuService,
  ) {
    super();
  }

  override register(): void | Promise<void> {
    this.dataViewerTabService.registerTabHandler();
    this.dataViewerTabService.register();
    this.tableFooterMenuService.register();
    this.resultSetTableFooterMenuService.register();
  }
}

export class DataViewerStartup extends Context.Service<DataViewerStartup, Effect.Effect<DataViewerBootstrap>>()(
  '@cloudbeaver/plugin-data-viewer/DataViewerStartup',
) {
  static readonly layer = Layer.effect(
    DataViewerStartup,
    Effect.gen(function* makeDataViewerStartup() {
      const tabs = yield* DataViewerTabs;
      const footer = yield* DataViewerFooterMenu;
      const resultSetFooter = yield* ResultSetFooterMenu;

      return yield* Effect.cached(
        Effect.gen(function* makeDataViewerBootstrap() {
          const tabService = yield* tabs;
          const menu = yield* footer;
          const resultMenu = yield* resultSetFooter;

          return new DataViewerBootstrap(tabService, menu, resultMenu);
        }),
      );
    }),
  );
}
