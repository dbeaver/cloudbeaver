/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer, type AnyLayer } from '@cloudbeaver/core-di';
import { TextValuePresentationBootstrap } from './ValuePanelPresentation/TextValue/TextValuePresentationBootstrap.js';
import { ImageValuePresentationBootstrap } from './ValuePanelPresentation/ImageValue/ImageValuePresentationBootstrap.js';
import { BooleanValuePresentationBootstrap } from './ValuePanelPresentation/BooleanValue/BooleanValuePresentationBootstrap.js';
import { TableViewerStorageService } from './TableViewer/TableViewerStorageService.js';
import { DataValuePanelService } from './TableViewer/ValuePanel/DataValuePanelService.js';
import { DataValuePanelBootstrap } from './TableViewer/ValuePanel/DataValuePanelBootstrap.js';
import { TableHeaderService } from './TableViewer/TableHeader/TableHeaderService.js';
import { TableFooterMenuService } from './TableViewer/TableFooter/TableFooterMenu/TableFooterMenuService.js';
import { TableRefreshActionBootstrap } from './TableViewer/TableFooter/TableFooterMenu/RefreshAction/TableRefreshActionBootstrap.js';
import { TableFetchSizeActionBootstrap } from './TableViewer/TableFooter/TableFooterMenu/FetchSizeAction/TableFetchSizeActionBootstrap.js';
import { DataViewerViewService } from './TableViewer/DataViewerViewService.js';
import { ResultSetTableFooterMenuService } from './ResultSet/ResultSetTableFooterMenuService.js';
import { LocaleService } from './LocaleService.js';
import { DataViewerTabService } from './DataViewerTabService.js';
import { DataViewerTableService } from './DataViewerTableService.js';
import { DataViewerSettingsService } from './DataViewerSettingsService.js';
import { DataViewerService } from './DataViewerService.js';
import { DataViewerDataChangeConfirmationService } from './DataViewerDataChangeConfirmationService.js';
import { DataViewerBootstrap } from './DataViewerBootstrap.js';
import { DataPresentationService } from './DataPresentationService.js';
import { IDatabaseDataSource } from './DatabaseDataModel/IDatabaseDataSource.js';
import { DatabaseDataActions } from './DatabaseDataModel/DatabaseDataActions.js';
import { DatabaseMetadataAction } from './DatabaseDataModel/Actions/General/DatabaseMetadataAction.js';
import { DatabaseRefreshAction } from './DatabaseDataModel/Actions/General/DatabaseRefreshAction.js';
import { DocumentDataAction } from './DatabaseDataModel/Actions/Document/DocumentDataAction.js';
import { IDatabaseDataActions } from './DatabaseDataModel/IDatabaseDataActions.js';
import { IDatabaseDataSelectAction } from './DatabaseDataModel/Actions/IDatabaseDataSelectAction.js';
import { IDatabaseDataEditAction } from './DatabaseDataModel/Actions/IDatabaseDataEditAction.js';
import { IDatabaseDataResultAction } from './DatabaseDataModel/Actions/IDatabaseDataResultAction.js';
import { DocumentEditAction } from './DatabaseDataModel/Actions/Document/DocumentEditAction.js';
import { GridEditAction } from './DatabaseDataModel/Actions/Grid/GridEditAction.js';
import { GridViewAction } from './DatabaseDataModel/Actions/Grid/GridViewAction.js';
import { GridHistoryAction } from './DatabaseDataModel/Actions/Grid/GridHistoryAction.js';
import { IDatabaseDataViewAction } from './DatabaseDataModel/Actions/IDatabaseDataViewAction.js';
import { IDatabaseReferencesAction } from './DatabaseDataModel/Actions/IDatabaseReferencesAction.js';
import { ResultSetDataAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetDataAction.js';
import { ResultSetEditAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetEditAction.js';
import { ResultSetViewAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetViewAction.js';
import { ResultSetSelectAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetSelectAction.js';
import { IDatabaseDataFormatAction } from './DatabaseDataModel/Actions/IDatabaseDataFormatAction.js';
import { ResultSetFormatAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetFormatAction.js';
import { IDatabaseDataMetadataAction } from './DatabaseDataModel/Actions/IDatabaseDataMetadataAction.js';
import { ResultSetDataContentAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetDataContentAction.js';
import { ResultSetReferencesAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetReferencesAction.js';
import { IDatabaseDataCacheAction } from './DatabaseDataModel/Actions/IDatabaseDataCacheAction.js';
import { ResultSetCacheAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetCacheAction.js';
import { IDatabaseDataResult } from './DatabaseDataModel/IDatabaseDataResult.js';
import { IDatabaseDataConstraintAction } from './DatabaseDataModel/Actions/IDatabaseDataConstraintAction.js';
import { DatabaseDataConstraintAction } from './DatabaseDataModel/Actions/DatabaseDataConstraintAction.js';

const moduleLayer: AnyLayer = Layer.wire(
  Layer.classes(
    BooleanValuePresentationBootstrap,
    DataValuePanelBootstrap,
    DataViewerBootstrap,
    ImageValuePresentationBootstrap,
    LocaleService,
    TableFetchSizeActionBootstrap,
    TableHeaderService,
    TableRefreshActionBootstrap,
    TextValuePresentationBootstrap,
    DataViewerSettingsService,
    DataPresentationService,
    TableViewerStorageService,
    DataValuePanelService,
    TableFooterMenuService,
    DataViewerViewService,
    ResultSetTableFooterMenuService,
    DataViewerTabService,
    DataViewerTableService,
    DataViewerService,
    DataViewerDataChangeConfirmationService,
  ),

  Layer.scopedService(IDatabaseDataActions, DatabaseDataActions),
  Layer.scopedService(IDatabaseDataMetadataAction, DatabaseMetadataAction),
  Layer.scopedService(DatabaseRefreshAction),

  Layer.scopedService(DocumentDataAction),
  Layer.scopedService(DocumentEditAction),

  Layer.scopedService(GridEditAction),
  Layer.scopedService(GridViewAction),
  Layer.scopedService(GridHistoryAction),

  Layer.scopedService(ResultSetDataAction),
  Layer.scopedService(ResultSetEditAction, [IDatabaseDataSource, IDatabaseDataResult, ResultSetDataAction, GridHistoryAction] as const),
  Layer.scopedService(ResultSetViewAction, [IDatabaseDataSource, IDatabaseDataResult, ResultSetDataAction, ResultSetEditAction] as const),
  Layer.scopedService(
    ResultSetSelectAction,
    [IDatabaseDataSource, IDatabaseDataResult, ResultSetDataAction, ResultSetViewAction, ResultSetEditAction] as const,
  ),
  Layer.scopedService(ResultSetFormatAction),
  Layer.scopedService(ResultSetCacheAction),
  Layer.scopedService(DatabaseDataConstraintAction),
  Layer.scopedService(ResultSetDataContentAction),
  Layer.scopedService(ResultSetReferencesAction),

  Layer.scopedFactory(IDatabaseDataResultAction, ({ resolve }) =>
    resolve(resolve(IDatabaseDataSource).actions.getConstructor(IDatabaseDataResultAction)),
  ),
  Layer.scopedFactory(IDatabaseDataEditAction, ({ resolve }) =>
    resolve(resolve(IDatabaseDataSource).actions.getConstructor(IDatabaseDataEditAction)),
  ),
  Layer.scopedFactory(IDatabaseDataViewAction, ({ resolve }) =>
    resolve(resolve(IDatabaseDataSource).actions.getConstructor(IDatabaseDataViewAction)),
  ),
  Layer.scopedFactory(IDatabaseReferencesAction, ({ resolve }) =>
    resolve(resolve(IDatabaseDataSource).actions.getConstructor(IDatabaseReferencesAction)),
  ),
  Layer.scopedFactory(IDatabaseDataFormatAction, ({ resolve }) =>
    resolve(resolve(IDatabaseDataSource).actions.getConstructor(IDatabaseDataFormatAction)),
  ),
  Layer.scopedFactory(IDatabaseDataCacheAction, ({ resolve }) =>
    resolve(resolve(IDatabaseDataSource).actions.getConstructor(IDatabaseDataCacheAction)),
  ),
  Layer.scopedFactory(IDatabaseDataSelectAction, ({ resolve }) =>
    resolve(resolve(IDatabaseDataSource).actions.getConstructor(IDatabaseDataSelectAction)),
  ),
  Layer.scopedFactory(IDatabaseDataConstraintAction, ({ resolve }) =>
    resolve(resolve(IDatabaseDataSource).actions.getConstructor(IDatabaseDataConstraintAction)),
  ),
);

export default moduleLayer;
