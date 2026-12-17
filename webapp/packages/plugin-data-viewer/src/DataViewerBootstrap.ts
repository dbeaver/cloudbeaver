/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { DataViewerTabService } from './DataViewerTabService.js';
import { ResultSetTableFooterMenuService } from './ResultSet/ResultSetTableFooterMenuService.js';
import { TableFooterMenuService } from './TableViewer/TableFooter/TableFooterMenu/TableFooterMenuService.js';
import { BooleanValuePresentationService } from './ValuePanelPresentation/BooleanValue/BooleanValuePresentationService.js';
import { DataValuePanelRegistrationService } from './TableViewer/ValuePanel/DataValuePanelRegistrationService.js';
import { ImageValuePresentationService } from './ValuePanelPresentation/ImageValue/ImageValuePresentationService.js';
import { TableFetchSizeActionService } from './TableViewer/TableFooter/TableFooterMenu/FetchSizeAction/TableFetchSizeActionService.js';
import { TableHeaderService } from './TableViewer/TableHeader/TableHeaderService.js';
import { TableRefreshActionService } from './TableViewer/TableFooter/TableFooterMenu/RefreshAction/TableRefreshActionService.js';
import { TextValuePresentationService } from './ValuePanelPresentation/TextValue/TextValuePresentationService.js';

@injectable(() => [
  BooleanValuePresentationService,
  DataValuePanelRegistrationService,
  ImageValuePresentationService,
  TableFetchSizeActionService,
  TableHeaderService,
  TableRefreshActionService,
  TextValuePresentationService,
  DataViewerTabService,
  TableFooterMenuService,
  ResultSetTableFooterMenuService,
])
export class DataViewerBootstrap extends Bootstrap {
  constructor(
    private readonly booleanValuePresentationService: BooleanValuePresentationService,
    private readonly dataValuePanelRegistrationService: DataValuePanelRegistrationService,
    private readonly imageValuePresentationService: ImageValuePresentationService,
    private readonly tableFetchSizeActionService: TableFetchSizeActionService,
    private readonly tableHeaderService: TableHeaderService,
    private readonly tableRefreshActionService: TableRefreshActionService,
    private readonly textValuePresentationService: TextValuePresentationService,
    private readonly dataViewerTabService: DataViewerTabService,
    private readonly tableFooterMenuService: TableFooterMenuService,
    private readonly resultSetTableFooterMenuService: ResultSetTableFooterMenuService,
  ) {
    super();
  }

  override register(): void {
    this.booleanValuePresentationService.register();
    this.dataValuePanelRegistrationService.register();

    this.dataViewerTabService.registerTabHandler();
    this.dataViewerTabService.register();
    this.tableFooterMenuService.register();
    this.resultSetTableFooterMenuService.register();

    this.imageValuePresentationService.register();
    this.tableFetchSizeActionService.register();
    this.tableHeaderService.register();
    this.tableRefreshActionService.register();
    this.textValuePresentationService.register();
  }
}
