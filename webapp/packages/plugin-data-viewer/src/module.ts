/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { connectionExecutionContextsLayer, connectionInfoLayer, connectionManagementLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy, type IModule } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { navNodeManagementLayer } from '@cloudbeaver/core-navigation-tree/module';
import { serverQuotasLayer } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { navigationTabsLayer } from '@cloudbeaver/plugin-navigation-tabs/module';
import { objectViewerTabsLayer } from '@cloudbeaver/plugin-object-viewer/module';

import { TextValuePresentationBootstrap, TextValuePresentationStartup } from './ValuePanelPresentation/TextValue/TextValuePresentationBootstrap.js';
import { ImageValuePresentationBootstrap, ImageValuePresentationStartup } from './ValuePanelPresentation/ImageValue/ImageValuePresentationBootstrap.js';
import { BooleanValuePresentationBootstrap, BooleanValuePresentationStartup } from './ValuePanelPresentation/BooleanValue/BooleanValuePresentationBootstrap.js';
import { TableViewerStorage, TableViewerStorageService } from './TableViewer/TableViewerStorageService.js';
import { DataValuePanel, DataValuePanelService } from './TableViewer/ValuePanel/DataValuePanelService.js';
import { DataValuePanelBootstrap, DataValuePanelStartup } from './TableViewer/ValuePanel/DataValuePanelBootstrap.js';
import { DataViewerTableHeader, TableHeaderService } from './TableViewer/TableHeader/TableHeaderService.js';
import { DataViewerFooterMenu, TableFooterMenuService } from './TableViewer/TableFooter/TableFooterMenu/TableFooterMenuService.js';
import { TableRefreshActionBootstrap, TableRefreshStartup } from './TableViewer/TableFooter/TableFooterMenu/RefreshAction/TableRefreshActionBootstrap.js';
import { TableFetchSizeActionBootstrap, TableFetchSizeStartup } from './TableViewer/TableFooter/TableFooterMenu/FetchSizeAction/TableFetchSizeActionBootstrap.js';
import { DataViewerActiveView, DataViewerViewService } from './TableViewer/DataViewerViewService.js';
import { ResultSetFooterMenu, ResultSetTableFooterMenuService } from './ResultSet/ResultSetTableFooterMenuService.js';
import { DataViewerLocale } from './LocaleService.js';
import { DataViewerTabs, DataViewerTabService } from './DataViewerTabService.js';
import { DataViewerTables, DataViewerTableService } from './DataViewerTableService.js';
import { DataViewerPreferences, DataViewerSettingsService } from './DataViewerSettingsService.js';
import { DataViewerAccess, DataViewerService } from './DataViewerService.js';
import { DataViewerChangeConfirmation, DataViewerDataChangeConfirmationService } from './DataViewerDataChangeConfirmationService.js';
import { DataViewerBootstrap, DataViewerStartup } from './DataViewerBootstrap.js';
import { DataPresentations, DataPresentationService } from './DataPresentationService.js';
import { DatabaseMetadataAction } from './DatabaseDataModel/Actions/General/DatabaseMetadataAction.js';
import { DatabaseRefreshAction } from './DatabaseDataModel/Actions/General/DatabaseRefreshAction.js';
import { DocumentDataAction } from './DatabaseDataModel/Actions/Document/DocumentDataAction.js';
import { IDatabaseDataEditAction } from './DatabaseDataModel/Actions/IDatabaseDataEditAction.js';
import { IDatabaseDataResultAction } from './DatabaseDataModel/Actions/IDatabaseDataResultAction.js';
import { DocumentEditAction } from './DatabaseDataModel/Actions/Document/DocumentEditAction.js';
import { GridEditAction } from './DatabaseDataModel/Actions/Grid/GridEditAction.js';
import { GridViewAction } from './DatabaseDataModel/Actions/Grid/GridViewAction.js';
import { GridHistoryAction } from './DatabaseDataModel/Actions/Grid/GridHistoryAction.js';
import { IDatabaseDataViewAction } from './DatabaseDataModel/Actions/IDatabaseDataViewAction.js';
import { ResultSetDataAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetDataAction.js';
import { ResultSetEditAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetEditAction.js';
import { ResultSetViewAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetViewAction.js';
import { ResultSetSelectAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetSelectAction.js';
import { ResultSetFormatAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetFormatAction.js';
import { IDatabaseDataMetadataAction } from './DatabaseDataModel/Actions/IDatabaseDataMetadataAction.js';
import { ResultSetDataContentAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetDataContentAction.js';
import { ResultSetReferencesAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetReferencesAction.js';
import { ResultSetCacheAction } from './DatabaseDataModel/Actions/ResultSet/ResultSetCacheAction.js';
import { DatabaseDataConstraintAction } from './DatabaseDataModel/Actions/DatabaseDataConstraintAction.js';
import { resultAction, ResultActionFactories, resultActionLayer } from './DatabaseDataModel/ResultActionFactory.js';
import { ResultActionScopes, ResultSourceActions } from './DatabaseDataModel/ResultActionScopes.js';

const dataViewerSettingsLayer = DataViewerPreferences.layer.pipe(Layer.provide(Layer.merge(coreRootLayer, settingsServicesLayer)));

const resultSourceActionsLayer = ResultSourceActions.layer.pipe(
  Layer.provideMerge(Layer.merge(ResultActionFactories.layer, ResultActionScopes.layer)),
);

export const dataViewerServicesLayer = Layer.merge(DataViewerAccess.layer, DataViewerChangeConfirmation.layer).pipe(
  Layer.provideMerge(Layer.mergeAll(dataViewerSettingsLayer, TableViewerStorage.layer, CommonDialogs.layer, resultSourceActionsLayer)),
  Layer.provide(Layer.mergeAll(coreRootLayer, connectionInfoLayer, notificationsLayer)),
);

const dataViewerTablesLayer = DataViewerTables.layer.pipe(
  Layer.provideMerge(dataViewerServicesLayer),
  Layer.provide(Layer.mergeAll(navNodeManagementLayer, connectionExecutionContextsLayer, coreRootLayer)),
);

const dataViewerPresentationsLayer = Layer.mergeAll(
  DataValuePanelStartup.layer,
  TextValuePresentationStartup.layer,
  ImageValuePresentationStartup.layer,
  BooleanValuePresentationStartup.layer,
).pipe(Layer.provideMerge(Layer.merge(DataValuePanel.layer, DataPresentations.layer)));

export const dataViewerTableHeaderLayer = DataViewerTableHeader.layer.pipe(Layer.provide(actionsAndMenusLayer));

const dataViewerMenusLayer = Layer.mergeAll(
  dataViewerTableHeaderLayer,
  DataViewerFooterMenu.layer,
  TableRefreshStartup.layer,
  TableFetchSizeStartup.layer,
  ResultSetFooterMenu.layer,
).pipe(
  Layer.provideMerge(DataViewerActiveView.layer.pipe(Layer.provide(navigationTabsLayer))),
  Layer.provide(Layer.mergeAll(actionsAndMenusLayer, Localization.layer, CommonDialogs.layer, notificationsLayer)),
);

const dataViewerStartupLayer = DataViewerStartup.layer.pipe(
  Layer.provideMerge(Layer.merge(DataViewerTabs.layer, dataViewerMenusLayer)),
  Layer.provide(
    Layer.mergeAll(
      navNodeManagementLayer,
      objectViewerTabsLayer,
      notificationsLayer,
      connectionManagementLayer,
      navigationTabsLayer,
      connectionInfoLayer,
      TableViewerStorage.layer,
    ),
  ),
);

const dataViewerModule: IModule = {
  name: '@cloudbeaver/plugin-data-viewer',
  effectLayer: Layer.mergeAll(
    dataViewerTablesLayer,
    dataViewerPresentationsLayer,
    dataViewerStartupLayer,
    DataViewerLocale.layer.pipe(Layer.provide(Localization.layer)),
    ResultSetReferencesAction.layer.pipe(Layer.provide(GraphQLTransport.layer)),
    ResultSetDataContentAction.layer.pipe(Layer.provide(Layer.merge(GraphQLTransport.layer, serverQuotasLayer))),
    resultActionLayer(
      resultAction(IDatabaseDataMetadataAction, ({ source, result }) => new DatabaseMetadataAction(source, result)),
      resultAction(DatabaseRefreshAction, ({ source, result }) => new DatabaseRefreshAction(source, result)),
      resultAction(DocumentDataAction, ({ source, result }) => new DocumentDataAction(source, result)),
      resultAction(DocumentEditAction, ({ source, result, getAction }) => new DocumentEditAction(source, result, getAction(DocumentDataAction))),
      resultAction(GridHistoryAction, ({ source, result }) => new GridHistoryAction(source, result)),
      resultAction(
        GridEditAction,
        ({ source, result, getAction }) => new GridEditAction(source, result, getAction(IDatabaseDataResultAction), getAction(GridHistoryAction)),
      ),
      resultAction(
        GridViewAction,
        ({ source, result, getAction }) =>
          new GridViewAction(source, result, getAction(IDatabaseDataResultAction), getAction(IDatabaseDataEditAction)),
      ),
      resultAction(ResultSetDataAction, ({ source, result }) => new ResultSetDataAction(source, result)),
      resultAction(
        ResultSetEditAction,
        ({ source, result, getAction }) => new ResultSetEditAction(source, result, getAction(ResultSetDataAction), getAction(GridHistoryAction)),
      ),
      resultAction(
        ResultSetViewAction,
        ({ source, result, getAction }) => new ResultSetViewAction(source, result, getAction(ResultSetDataAction), getAction(ResultSetEditAction)),
      ),
      resultAction(
        ResultSetSelectAction,
        ({ source, result, getAction }) =>
          new ResultSetSelectAction(source, result, getAction(ResultSetDataAction), getAction(ResultSetViewAction), getAction(ResultSetEditAction)),
      ),
      resultAction(
        ResultSetFormatAction,
        ({ source, result, getAction }) =>
          new ResultSetFormatAction(source, result, getAction(IDatabaseDataViewAction), getAction(IDatabaseDataEditAction)),
      ),
      resultAction(ResultSetCacheAction, ({ source, result, getAction }) => new ResultSetCacheAction(source, result, getAction(ResultSetDataAction))),
      resultAction(DatabaseDataConstraintAction, ({ source, result }) => new DatabaseDataConstraintAction(source, result)),
    ),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(BooleanValuePresentationBootstrap))
      .addSingleton(Bootstrap, proxy(DataValuePanelBootstrap))
      .addSingleton(Bootstrap, proxy(DataViewerBootstrap))
      .addSingleton(Bootstrap, proxy(ImageValuePresentationBootstrap))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(DataViewerLocale), App))
      .addSingleton(Bootstrap, proxy(TableFetchSizeActionBootstrap))
      .addSingleton(Bootstrap, proxy(TableHeaderService))
      .addSingleton(Bootstrap, proxy(TableRefreshActionBootstrap))
      .addSingleton(Bootstrap, proxy(TextValuePresentationBootstrap))
      .addSingleton(Dependency, proxy(DataViewerSettingsService))
      .addSingleton(DataPresentationService, factory(app => app.getEffectService(DataPresentations), App))
      .addSingleton(TextValuePresentationBootstrap, factory(app => app.getEffectService(TextValuePresentationStartup), App))
      .addSingleton(ImageValuePresentationBootstrap, factory(app => app.getEffectService(ImageValuePresentationStartup), App))
      .addSingleton(BooleanValuePresentationBootstrap, factory(app => app.getEffectService(BooleanValuePresentationStartup), App))
      .addSingleton(TableViewerStorageService, factory(app => app.getEffectService(TableViewerStorage), App))
      .addSingleton(DataValuePanelService, factory(app => app.getEffectService(DataValuePanel), App))
      .addSingleton(DataValuePanelBootstrap, factory(app => app.getEffectService(DataValuePanelStartup), App))
      .addSingleton(TableHeaderService, factory(app => app.getEffectService(DataViewerTableHeader), App))
      .addSingleton(TableFooterMenuService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataViewerFooterMenu)), App))
      .addSingleton(TableRefreshActionBootstrap, factory(app => app.getEffectService(TableRefreshStartup), App))
      .addSingleton(TableFetchSizeActionBootstrap, factory(app => app.getEffectService(TableFetchSizeStartup), App))
      .addSingleton(DataViewerViewService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataViewerActiveView)), App))
      .addSingleton(ResultSetTableFooterMenuService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ResultSetFooterMenu)), App))
      .addSingleton(DataViewerTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataViewerTabs)), App))
      .addSingleton(DataViewerTableService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataViewerTables)), App))
      .addSingleton(
        DataViewerSettingsService,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataViewerPreferences).service), App),
      )
      .addSingleton(DataViewerService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataViewerAccess).service), App))
      .addSingleton(
        DataViewerDataChangeConfirmationService,
        factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataViewerChangeConfirmation).service), App),
      )
      .addSingleton(DataViewerBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(DataViewerStartup)), App));
  },
};

export default ModuleRegistry.add(dataViewerModule);
