/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { promptForFiles } from '@cloudbeaver/core-browser';
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { ACTION_DOWNLOAD, ACTION_UPLOAD, ActionService, MenuService } from '@cloudbeaver/core-view';
import {
  createResultSetBlobValue,
  DATA_CONTEXT_DV_DDM,
  DATA_CONTEXT_DV_DDM_RESULT_INDEX,
  DATA_CONTEXT_DV_RESULT_KEY,
  DatabaseDataFeature,
  DatabaseEditChangeType,
  DataViewerService,
  IDatabaseDataEditAction,
  IDatabaseDataFormatAction,
  IDatabaseDataSelectAction,
  isDatabaseMenuLoading,
  ResultSetDataContentAction,
} from '@cloudbeaver/plugin-data-viewer';

@injectable(() => [NotificationService, DataViewerService, ActionService, MenuService])
export class DataGridContextMenuSaveContentService {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly dataViewerService: DataViewerService,
    private readonly actionService: ActionService,
    private readonly menuService: MenuService,
  ) {}

  register(): void {
    this.menuService.addCreator({
      root: true,
      contexts: [DATA_CONTEXT_DV_DDM, DATA_CONTEXT_DV_DDM_RESULT_INDEX, DATA_CONTEXT_DV_RESULT_KEY],
      isApplicable: context => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const allowedFeatures = [DatabaseDataFeature.DataEditor, DatabaseDataFeature.QueryResult];

        return allowedFeatures.some(feature => model.source.hasFeature(feature));
      },
      getItems: (context, items) => [...items, ACTION_UPLOAD, ACTION_DOWNLOAD],
    });

    this.actionService.addHandler({
      id: 'data-grid-save-content-handler',
      actions: [ACTION_UPLOAD, ACTION_DOWNLOAD],
      contexts: [DATA_CONTEXT_DV_DDM, DATA_CONTEXT_DV_DDM_RESULT_INDEX, DATA_CONTEXT_DV_RESULT_KEY],
      isHidden: (context, action) => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;
        const key = context.get(DATA_CONTEXT_DV_RESULT_KEY)!;

        const content = model.source.getAction(resultIndex, ResultSetDataContentAction);
        const format = model.source.getAction(resultIndex, IDatabaseDataFormatAction);
        const editor = model.source.getAction(resultIndex, IDatabaseDataEditAction);
        const select = model.source.getAction(resultIndex, IDatabaseDataSelectAction);
        const cellHolder = format.get(key);
        const hasSingleCellSelected = select?.getActiveElements().length === 1;

        if (action === ACTION_DOWNLOAD) {
          return !content.isDownloadable(cellHolder) || !this.dataViewerService.canExportData || !hasSingleCellSelected;
        }

        if (action === ACTION_UPLOAD) {
          return (
            !format.isBinary(cellHolder) ||
            model.isReadonly(resultIndex) ||
            (format.isReadOnly(key) && editor.getElementState(key) !== DatabaseEditChangeType.add) ||
            !hasSingleCellSelected
          );
        }

        return true;
      },
      isDisabled(context, action) {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;
        const key = context.get(DATA_CONTEXT_DV_RESULT_KEY)!;

        const content = model.source.getAction(resultIndex, ResultSetDataContentAction);

        if (action === ACTION_DOWNLOAD || action === ACTION_UPLOAD) {
          return isDatabaseMenuLoading(context, model) || content.isLoading(key);
        }

        return false;
      },
      handler: async (context, action) => {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;

        if (model.isLoading()) {
          return;
        }

        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;
        const key = context.get(DATA_CONTEXT_DV_RESULT_KEY)!;

        const content = model.source.getAction(resultIndex, ResultSetDataContentAction);

        if (content.isLoading(key)) {
          return;
        }

        const edit = model.source.getAction(resultIndex, IDatabaseDataEditAction);

        if (action === ACTION_DOWNLOAD) {
          try {
            await content.downloadFileData(key);
          } catch (exception: any) {
            this.notificationService.logException(exception, 'data_grid_table_context_menu_save_value_error');
          }
        }

        if (action === ACTION_UPLOAD) {
          try {
            const files = await promptForFiles();
            const file = files?.[0] ?? undefined;

            if (file) {
              edit.set(key, createResultSetBlobValue(file));
            }
          } catch (exception: any) {
            this.notificationService.logException(exception, 'ui_upload_file_fail');
          }
        }
      },
    });
  }
}
