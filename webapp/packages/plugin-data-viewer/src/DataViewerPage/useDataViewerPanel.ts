/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { type ITab, NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import type { IObjectViewerTabState } from '@cloudbeaver/plugin-object-viewer';

import { ContainerDataSource } from '../ContainerDataSource.js';
import { type IDatabaseDataModel } from '../DatabaseDataModel/IDatabaseDataModel.js';
import { DataPresentationService } from '../DataPresentationService.js';
import { DataViewerDataChangeConfirmationService } from '../DataViewerDataChangeConfirmationService.js';
import { DataViewerTableService } from '../DataViewerTableService.js';
import { DataViewerTabService } from '../DataViewerTabService.js';
import type { IDataViewerPageState } from '../IDataViewerPageState.js';
import { TableViewerStorageService } from '../TableViewer/TableViewerStorageService.js';
import { type IDataViewerDatabaseDataModel, useDataViewerModel } from '../useDataViewerModel.js';

export function useDataViewerPanel(tab: ITab<IObjectViewerTabState>): IDataViewerDatabaseDataModel {
  const dataViewerTableService = useService(DataViewerTableService);
  const tableViewerStorageService = useService(TableViewerStorageService);
  const navNodeManagerService = useService(NavNodeManagerService);
  const dataViewerTabService = useService(DataViewerTabService);
  const dataPresentationService = useService(DataPresentationService);
  const dataViewerDataChangeConfirmationService = useService(DataViewerDataChangeConfirmationService);
  const navigationTabsService = useService(NavigationTabsService);

  const model = useDataViewerModel(
    tab.handlerState.connectionKey,
    connection => {
      const node = navNodeManagerService.getNode({
        nodeId: tab.handlerState.objectId,
        parentId: tab.handlerState.parentId,
      });

      if (!navNodeManagerService.isNodeHasData(node)) {
        return;
      }

      let unattached: IDatabaseDataModel<ContainerDataSource> | undefined;

      navigationTabsService.mutateTab(tab, current => {
        const draft = current.handlerState;
        let model = tableViewerStorageService.get<IDatabaseDataModel<ContainerDataSource>>(current.handlerState.tableId || '');

        if (model && !model.isDisabled() && model.source.results.length > 0) {
          model.resetData();
        }

        if (!model) {
          const created = dataViewerTableService.create(connection, node);
          const { page } = dataViewerTabService;
          let pageState: IDataViewerPageState | undefined;

          navigationTabsService.mutateTab(current, owned => {
            if (owned.handlerState !== draft) {
              return;
            }

            owned.handlerState.tableId = created.id;

            if (
              page.updateState(
                owned,
                state =>
                  state || {
                    resultIndex: 0,
                    presentationId: '',
                    valuePresentationId: null,
                    persistedState: {},
                  },
              )
            ) {
              pageState = page.getState(owned);
            }
          });

          if (!pageState) {
            unattached = created;
            return;
          }

          const persistedState = pageState.persistedState;
          model = created;
          model.source.loadPersistedState(persistedState, write => {
            navigationTabsService.mutateTab(current, owned => {
              if (
                owned.handlerState === draft &&
                draft.tableId === created.id &&
                page.getState(owned)?.persistedState === persistedState &&
                tableViewerStorageService.get<IDatabaseDataModel<ContainerDataSource>>(created.id) === created
              ) {
                write();
              }
            });
          });

          const presentation = dataPresentationService.get(pageState.presentationId);

          if (presentation?.dataFormat !== undefined) {
            model.setDataFormat(presentation.dataFormat);
          }

          model.source.setOutdated();
          dataViewerDataChangeConfirmationService.trackTableDataUpdate(model.id);
        }

        if (node?.name) {
          model.setName(node.name);
        }
      });

      return unattached ? disposeUnattachedModel(tableViewerStorageService, unattached) : undefined;
    },
    tab.handlerState.tableId,
  );

  return model;
}

async function disposeUnattachedModel(storage: TableViewerStorageService, model: IDatabaseDataModel<ContainerDataSource>): Promise<void> {
  if (storage.get<IDatabaseDataModel<ContainerDataSource>>(model.id) !== model) {
    return;
  }

  await model.dispose();

  if (storage.get<IDatabaseDataModel<ContainerDataSource>>(model.id) === model) {
    storage.remove(model.id);
  }
}
