/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { ACTION_IMPORT, ActionService, menuExtractItems, MenuService } from '@cloudbeaver/core-view';
import { ConnectionInfoResource, createConnectionParam, EConnectionFeature } from '@cloudbeaver/core-connections';
import {
  DATA_CONTEXT_DV_DDM,
  DATA_CONTEXT_DV_DDM_RESULT_INDEX,
  DATA_CONTEXT_DV_PRESENTATION,
  DATA_VIEWER_DATA_MODEL_ACTIONS_MENU,
  DatabaseDataFeature,
  DataViewerPresentationType,
  type IDataViewerPresentation,
  isDatabaseMenuLoading,
  isResultSetDataModel,
  ResultSetDataSource,
  type IDatabaseDataModel,
} from '@cloudbeaver/plugin-data-viewer';

import { DataImportDialogLazy } from './DataImportDialog/DataImportDialogLazy.js';
import { DataImportService } from './DataImportService.js';

@injectable(() => [MenuService, ActionService, CommonDialogService, DataImportService, ConnectionInfoResource])
export class DataImportBootstrap extends Bootstrap {
  constructor(
    private readonly menuService: MenuService,
    private readonly actionService: ActionService,
    private readonly commonDialogService: CommonDialogService,
    private readonly dataImportService: DataImportService,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {
    super();
  }

  override register() {
    this.actionService.addHandler({
      id: 'data-import-base-handler',
      contexts: [DATA_CONTEXT_DV_DDM, DATA_CONTEXT_DV_DDM_RESULT_INDEX],
      actions: [ACTION_IMPORT],
      isActionApplicable: context => isResultSetDataModel(context.get(DATA_CONTEXT_DV_DDM)),
      isDisabled(context) {
        const model = context.get(DATA_CONTEXT_DV_DDM)!;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;

        return isDatabaseMenuLoading(context, model) || model.isDisabled(resultIndex) || !model.source.getResult(resultIndex);
      },
      getActionInfo(_, action) {
        if (action === ACTION_IMPORT) {
          return { ...action.info, icon: '/icons/data-import.svg' };
        }

        return action.info;
      },
      handler: async (context, action) => {
        const model = context.get(DATA_CONTEXT_DV_DDM)! as any;
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;

        if (!isResultSetDataModel(model)) {
          throw new Error('Execution context is not provided');
        }

        if (action === ACTION_IMPORT) {
          if (model.isLoading() || model.isDisabled(resultIndex) || !this.canImport(model, resultIndex, context.get(DATA_CONTEXT_DV_PRESENTATION))) {
            return;
          }

          const result = model.source.getResult(resultIndex);

          if (!result?.id) {
            throw new Error('Result must be provided');
          }

          const executionContext = model.source.executionContext?.context;

          if (!executionContext) {
            throw new Error('Execution context must be provided');
          }

          const connectionKey = createConnectionParam(executionContext.projectId, executionContext.connectionId);
          const { status, result: dialogResult } = await this.commonDialogService.open(DataImportDialogLazy, {
            tableName: model.name ?? model.id,
            connectionKey,
          });

          if (status === DialogueStateResult.Resolved && dialogResult) {
            const success = await this.dataImportService.importData(
              connectionKey,
              executionContext.id,
              result.id,
              dialogResult.processorId,
              dialogResult.file,
              dialogResult.settings,
              dialogResult.processorProperties,
            );

            if (success) {
              await model.refresh();
            }
          }
        }
      },
    });

    this.menuService.addCreator({
      menus: [DATA_VIEWER_DATA_MODEL_ACTIONS_MENU],
      contexts: [DATA_CONTEXT_DV_DDM, DATA_CONTEXT_DV_DDM_RESULT_INDEX],
      isApplicable: context => {
        const model = context.get(DATA_CONTEXT_DV_DDM)! as unknown as IDatabaseDataModel<ResultSetDataSource>;
        const presentation = context.get(DATA_CONTEXT_DV_PRESENTATION);
        const resultIndex = context.get(DATA_CONTEXT_DV_DDM_RESULT_INDEX)!;

        return this.canImport(model, resultIndex, presentation);
      },
      getItems(_, items) {
        return [...items, ACTION_IMPORT];
      },
      orderItems(_, items) {
        const extracted = menuExtractItems(items, [ACTION_IMPORT]);
        return [...items, ...extracted];
      },
    });
  }

  private canImport(model: IDatabaseDataModel<ResultSetDataSource>, resultIndex: number, presentation: IDataViewerPresentation | undefined): boolean {
    const executionContext = model.source.executionContext?.context;

    if (executionContext) {
      const connectionKey = createConnectionParam(executionContext.projectId, executionContext.connectionId);
      const connection = this.connectionInfoResource.get(connectionKey);

      if (connection?.features.includes(EConnectionFeature.restrictDataImport)) {
        return false;
      }
    }

    return (
      model.source.hasFeature(DatabaseDataFeature.DataEditor) &&
      !model.isReadonly(resultIndex) &&
      !this.dataImportService.disabled &&
      !presentation?.readonly &&
      (!presentation || presentation.type === DataViewerPresentationType.Data)
    );
  }
}
