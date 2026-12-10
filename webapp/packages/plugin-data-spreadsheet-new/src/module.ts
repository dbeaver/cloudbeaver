/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { SpreadsheetBootstrap } from './SpreadsheetBootstrap.js';
import { DataGridSettingsService } from './DataGridSettingsService.js';
import { DataGridContextMenuSaveContentService } from './DataGrid/DataGridContextMenu/DataGridContextMenuSaveContentService.js';
import { DataGridContextMenuOrderService } from './DataGrid/DataGridContextMenu/DataGridContextMenuOrderService.js';
import { DataGridContextMenuFilterService } from './DataGrid/DataGridContextMenu/DataGridContextMenuFilter/DataGridContextMenuFilterService.js';
import { DataGridContextMenuCellEditingService } from './DataGrid/DataGridContextMenu/DataGridContextMenuCellEditingService.js';
import { DataGridContextMenuGenerateSqlService } from './DataGrid/DataGridContextMenu/DataGridContextMenuGenerateSqlService.js';

export default Layer.module(
  DataGridSettingsService,
  SpreadsheetBootstrap,
  LocaleService,
  DataGridContextMenuCellEditingService,
  DataGridContextMenuSaveContentService,
  DataGridContextMenuGenerateSqlService,
  DataGridContextMenuOrderService,
  DataGridContextMenuFilterService,
);
