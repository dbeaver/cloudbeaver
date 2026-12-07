/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ConnectionExecutionContextService } from '@cloudbeaver/core-connections';
import {
  Bootstrap,
  conditional,
  Dependency,
  external,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { AsyncTaskInfoService, ServerSettingsManagerService, SettingsTransformationService } from '@cloudbeaver/core-root';
import { ApplicationSettingsRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationSettingsRegistration.js';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { SettingsManagerService, SettingsProviderService, SettingsResolverService } from '@cloudbeaver/core-settings';
import { MetadataMap } from '@cloudbeaver/core-utils';
import { Context } from 'effect';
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
import { resolveResultSetActionComposition, ResultSetActionComposition } from './ResultSet/composeResultSetActions.js';
import { LocaleService } from './LocaleService.js';
import { DataViewerTabService } from './DataViewerTabService.js';
import { DataViewerTableService } from './DataViewerTableService.js';
import { ContainerDataSource, type IDataContainerOptions } from './ContainerDataSource.js';
import { DataViewerSettingsService } from './DataViewerSettingsService.js';
import {
  activateDataViewerSettings,
  DataViewerSettingsRegistration,
  DataViewerSettingsRegistrationInputs,
} from './DataViewerSettingsRegistration.js';
import { DataViewerService } from './DataViewerService.js';
import { DataViewerDataChangeConfirmationService } from './DataViewerDataChangeConfirmationService.js';
import { DataViewerBootstrap } from './DataViewerBootstrap.js';
import { DataPresentationService } from './DataPresentationService.js';
import { IDatabaseDataSource } from './DatabaseDataModel/IDatabaseDataSource.js';
import { DatabaseDataActions } from './DatabaseDataModel/DatabaseDataActions.js';
import { DatabaseMetadataAction } from './DatabaseDataModel/Actions/General/DatabaseMetadataAction.js';
import { ResultPresentationState } from './DatabaseDataModel/ResultPresentationState.js';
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

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer',

  configure: (serviceCollection, registerAfterBootstrap?: RegisterAfterBootstrap, registerBootstrapSlot?: RegisterBootstrapSlot) => {
    if (registerBootstrapSlot) {
      serviceCollection.addSingleton(LocaleService);
      registerBootstrapSlot(provider => provider.getService(BooleanValuePresentationBootstrap));
      registerBootstrapSlot(provider => provider.getService(DataValuePanelBootstrap));
      registerBootstrapSlot(provider => provider.getService(DataViewerBootstrap));
      registerBootstrapSlot(provider => provider.getService(ImageValuePresentationBootstrap));
      registerBootstrapSlot(provider => provider.getService(LocaleService));
      registerBootstrapSlot(provider => provider.getService(TableFetchSizeActionBootstrap));
      registerBootstrapSlot(provider => {
        const bootstrap = provider.getService(TableHeaderService);

        return { register: () => bootstrap.registerWithProvider(provider), load: () => bootstrap.load() };
      });

      registerBootstrapSlot(provider => provider.getService(TableRefreshActionBootstrap));
      registerBootstrapSlot(provider => provider.getService(TextValuePresentationBootstrap));
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(BooleanValuePresentationBootstrap))
        .addSingleton(Bootstrap, proxy(DataValuePanelBootstrap))
        .addSingleton(Bootstrap, proxy(DataViewerBootstrap))
        .addSingleton(Bootstrap, proxy(ImageValuePresentationBootstrap))
        .addSingleton(Bootstrap, LocaleService)
        .addSingleton(Bootstrap, proxy(TableFetchSizeActionBootstrap))
        .addSingleton(Bootstrap, proxy(TableHeaderService))
        .addSingleton(Bootstrap, proxy(TableRefreshActionBootstrap))
        .addSingleton(Bootstrap, proxy(TextValuePresentationBootstrap));
    }

    if (registerAfterBootstrap) {
      registerAfterBootstrap(provider => {
        provider.getService(DataViewerSettingsService);
      });
    } else {
      serviceCollection.addSingleton(Dependency, proxy(DataViewerSettingsService));
    }

    serviceCollection
      .addSingleton(DataPresentationService)
      .addSingleton(TextValuePresentationBootstrap)
      .addSingleton(ImageValuePresentationBootstrap)
      .addSingleton(BooleanValuePresentationBootstrap)
      .addSingleton(TableViewerStorageService)
      .addSingleton(DataValuePanelService)
      .addSingleton(DataValuePanelBootstrap)
      .addSingleton(TableHeaderService)
      .addSingleton(TableFooterMenuService)
      .addSingleton(TableRefreshActionBootstrap)
      .addSingleton(TableFetchSizeActionBootstrap)
      .addSingleton(DataViewerViewService)
      .addSingleton(ResultSetTableFooterMenuService)
      .addSingleton(DataViewerTabService)
      .addSingleton(DataViewerTableService, provider => {
        const nodes = provider.getService(NavNodeManagerService);
        const storage = provider.getService(TableViewerStorageService);
        const graphQL = provider.getService(GraphQLService);
        const tasks = provider.getService(AsyncTaskInfoService);
        const contexts = provider.getService(ConnectionExecutionContextService);
        const dataViewer = provider.getService(DataViewerService);
        const settings = provider.getService(DataViewerSettingsService);
        const createActions = provider.getService(ResultSetActionComposition).forOptions<IDataContainerOptions>();

        return new DataViewerTableService(
          () => new ContainerDataSource(provider, graphQL, tasks, contexts, createActions),
          nodes,
          storage,
          dataViewer,
          settings,
        );
      })
      .addSingleton(DataViewerSettingsService, provider => {
        const inputs = DataViewerSettingsRegistrationInputs.of([
          provider.getService(SettingsProviderService),
          provider.getService(SettingsManagerService),
          provider.getService(SettingsResolverService),
          provider.getService(SettingsTransformationService),
          provider.getService(ServerSettingsManagerService),
        ]);

        const [registration] = provider.getServices(ApplicationSettingsRegistration);

        if (registration) {
          return Context.get(
            registration.acquire(DataViewerSettingsRegistration.layer, Context.make(DataViewerSettingsRegistrationInputs, inputs)),
            DataViewerSettingsRegistration,
          );
        }

        return activateDataViewerSettings(inputs);
      })
      .addSingleton(DataViewerService)
      .addSingleton(DataViewerDataChangeConfirmationService)
      .addSingleton(DataViewerBootstrap)
      .addSingleton(ResultSetActionComposition, resolveResultSetActionComposition)

      .addScoped(IDatabaseDataActions, DatabaseDataActions)
      .addTransient(IDatabaseDataSource, external())

      .addTransient(IDatabaseDataResult, external())
      .addScoped(IDatabaseDataMetadataAction, DatabaseMetadataAction)
      .addScoped(ResultPresentationState, () => new ResultPresentationState(() => new MetadataMap<string, unknown>()))
      .addScoped(DatabaseRefreshAction)

      .addScoped(DocumentDataAction)
      .addScoped(DocumentEditAction)

      .addScoped(GridEditAction)
      .addScoped(GridViewAction)
      .addScoped(GridHistoryAction)

      .addScoped(ResultSetDataAction)
      .addScoped(ResultSetEditAction)
      .addScoped(ResultSetViewAction)
      .addScoped(ResultSetSelectAction)
      .addScoped(ResultSetFormatAction)
      .addScoped(ResultSetCacheAction)
      .addScoped(DatabaseDataConstraintAction)
      .addScoped(ResultSetDataContentAction)
      .addScoped(ResultSetReferencesAction)

      .addScoped(
        IDatabaseDataResultAction,
        conditional(actions => proxy(actions.actions.getConstructor(IDatabaseDataResultAction)), IDatabaseDataSource),
      )
      .addScoped(
        IDatabaseDataEditAction,
        conditional(actions => proxy(actions.actions.getConstructor(IDatabaseDataEditAction)), IDatabaseDataSource),
      )
      .addScoped(
        IDatabaseDataViewAction,
        conditional(actions => proxy(actions.actions.getConstructor(IDatabaseDataViewAction)), IDatabaseDataSource),
      )
      .addScoped(
        IDatabaseReferencesAction,
        conditional(actions => proxy(actions.actions.getConstructor(IDatabaseReferencesAction)), IDatabaseDataSource),
      )
      .addScoped(
        IDatabaseDataFormatAction,
        conditional(actions => proxy(actions.actions.getConstructor(IDatabaseDataFormatAction)), IDatabaseDataSource),
      )
      .addScoped(
        IDatabaseDataCacheAction,
        conditional(actions => proxy(actions.actions.getConstructor(IDatabaseDataCacheAction)), IDatabaseDataSource),
      )
      .addScoped(
        IDatabaseDataSelectAction,
        conditional(actions => proxy(actions.actions.getConstructor(IDatabaseDataSelectAction)), IDatabaseDataSource),
      )
      .addScoped(
        IDatabaseDataConstraintAction,
        conditional(actions => proxy(actions.actions.getConstructor(IDatabaseDataConstraintAction)), IDatabaseDataSource),
      );
  },
});
