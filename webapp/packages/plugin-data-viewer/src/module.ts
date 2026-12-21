/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { acquireObjectViewer } from '@cloudbeaver/plugin-object-viewer/module';
import { ProductServer, ProductSession } from '@cloudbeaver/core-root/module';
import { ProductConnections } from '@cloudbeaver/core-connections/module';
import { productUI, ProductUI } from '@cloudbeaver/core-ui/module';
import { Context, Effect, Layer } from 'effect';

import { ConnectionExecutionContextService } from '@cloudbeaver/core-connections';
import {
  Bootstrap,
  conditional,
  Dependency,
  external,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { AsyncTaskInfoService, ServerSettingsManagerService, SettingsTransformationService } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ApplicationSettingsRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationSettingsRegistration.js';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import { SettingsManagerService, SettingsProviderService, SettingsResolverService } from '@cloudbeaver/core-settings';
import { MetadataMap } from '@cloudbeaver/core-utils';
import { registerKeyBindingHandler } from '@cloudbeaver/core-view';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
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
import { acquireDataViewerViewActions } from './TableViewer/DataViewerViewActions.js';
import { ResultSetTableFooterMenuService } from './ResultSet/ResultSetTableFooterMenuService.js';
import { acquireResultActions, resolveResultSetActionComposition, ResultSetActionComposition } from './ResultSet/composeResultSetActions.js';
import { registerLocale } from './LocaleService.js';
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

class ViewerPresentations extends Context.Service<ViewerPresentations>()('cloudbeaver/ViewerPresentations', {
  make: Effect.gen(function* acquireViewerPresentations() {
    const { view, dialogs, localization } = yield* ProductUI;
    const presentations = new DataPresentationService();
    const values = new DataValuePanelService();

    return {
      presentations,
      values,
      view,
      dialogs,
      boolean: new BooleanValuePresentationBootstrap(values),
      image: new ImageValuePresentationBootstrap(values),
      text: new TextValuePresentationBootstrap(values),
      panel: new DataValuePanelBootstrap(presentations, values),
      fetchSize: new TableFetchSizeActionBootstrap(view.menus),
      refresh: new TableRefreshActionBootstrap(view.actions, view.menus, localization, dialogs),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireViewerPresentations(services?: ApplicationServices): ViewerPresentations['Service'] | undefined {
  const ui = productUI(services);
  return ui && Context.get(ui.registration.acquire(ViewerPresentations.layer, Context.make(ProductUI, ui)), ViewerPresentations);
}

class QueryViewer extends Context.Service<QueryViewer>()('cloudbeaver/QueryViewer', {
  make: Effect.gen(function* acquireViewer() {
    const { registration, dialogs, notifications } = yield* ProductUI;
    const { settings } = yield* ProductSession;
    const { transforms, manager, grants } = yield* ProductServer;
    const { connectionResource } = yield* ProductConnections;
    const inputs = DataViewerSettingsRegistrationInputs.of([settings.provider, settings.manager, settings.resolver, transforms, manager]);
    const preferences = Context.get(
      registration.acquire(DataViewerSettingsRegistration.layer, Context.make(DataViewerSettingsRegistrationInputs, inputs)),
      DataViewerSettingsRegistration,
    );

    const storage = new TableViewerStorageService();

    return {
      storage,
      preferences,
      settingsProvider: settings.provider,
      viewer: new DataViewerService(preferences, grants, connectionResource),
      confirmation: new DataViewerDataChangeConfirmationService(dialogs, storage, notifications),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireQueryViewer(services?: ApplicationServices): QueryViewer['Service'] | undefined {
  const ui = productUI(services);

  if (!ui || !services) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
    Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
  );

  return Context.get(ui.registration.acquire(QueryViewer.layer, inputs), QueryViewer);
}

export { acquireResultActions, composeResultSetActions } from './ResultSet/composeResultSetActions.js';
export { createDatabaseDataActions } from './DatabaseDataModel/DatabaseDataActions.js';

class ViewerInputs extends Context.Service<
  ViewerInputs,
  {
    readonly objects: NonNullable<ReturnType<typeof acquireObjectViewer>>;
    readonly queries: QueryViewer['Service'];
    readonly actions: NonNullable<ReturnType<typeof acquireResultActions>>;
  }
>()('cloudbeaver/ViewerInputs') {}

class TableViewer extends Context.Service<TableViewer>()('cloudbeaver/TableViewer', {
  make: Effect.gen(function* acquireTables() {
    const { objects, queries, actions } = yield* ViewerInputs;
    const { manager, tabs, connections, operations, pages } = objects;
    const { notifications, registration, localization, view } = yield* ProductUI;
    const tableView = new DataViewerViewService(tabs, acquireDataViewerViewActions(registration));
    const header = new TableHeaderService(view.menus, view.actions, view.bindings);
    const footer = new TableFooterMenuService(view.actions, view.bindings, tableView, localization, view.menus);
    const resultFooter = new ResultSetTableFooterMenuService(view.actions, view.menus, notifications);
    const tab = new DataViewerTabService(
      manager,
      objects.objects,
      pages,
      notifications,
      operations.manager,
      tabs,
      connections.connectionResource,
      queries.storage,
    );

    yield* Effect.addFinalizer(() => Effect.sync(() => tab.dispose()));
    const table = new DataViewerTableService(
      () => new ContainerDataSource(undefined, actions.graphql, actions.tasks, actions.execution, actions.forOptions<IDataContainerOptions>()),
      manager,
      queries.storage,
      queries.viewer,
      queries.preferences,
    );

    const bootstrap = new DataViewerBootstrap(tab, footer, resultFooter);

    return {
      tableView,
      header,
      footer,
      resultFooter,
      tab,
      table,
      bootstrap,
      startup: { register: () => bootstrap.registerWithApplicationRegistration(registration), load: () => bootstrap.load() },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireTableViewer(services?: ApplicationServices): TableViewer['Service'] | undefined {
  const ui = productUI(services);
  const objects = acquireObjectViewer(services);
  const queries = acquireQueryViewer(services);
  const actions = acquireResultActions(services);

  if (!ui || !objects || !queries || !actions) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(Context.add(ViewerInputs, { objects, queries, actions }));

  return Context.get(ui.registration.acquire(TableViewer.layer, inputs), TableViewer);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const viewer = acquireViewerPresentations(services);

    const tables = acquireTableViewer(services);
    const ui = productUI(services);

    if (registerBootstrapSlot && services && viewer && tables && ui) {
      const { application } = Context.getUnsafe(services, ProductSession);
      serviceCollection
        .addTransient(TableHeaderService, value(tables.header))
        .addTransient(TableFooterMenuService, value(tables.footer))
        .addTransient(DataViewerViewService, value(tables.tableView))
        .addTransient(ResultSetTableFooterMenuService, value(tables.resultFooter))
        .addTransient(DataViewerTabService, value(tables.tab))
        .addTransient(DataViewerTableService, value(tables.table))
        .addTransient(DataViewerBootstrap, value(tables.bootstrap));

      serviceCollection
        .addTransient(BooleanValuePresentationBootstrap, value(viewer.boolean))
        .addTransient(ImageValuePresentationBootstrap, value(viewer.image))
        .addTransient(TextValuePresentationBootstrap, value(viewer.text))
        .addTransient(DataValuePanelBootstrap, value(viewer.panel))
        .addTransient(TableFetchSizeActionBootstrap, value(viewer.fetchSize))
        .addTransient(TableRefreshActionBootstrap, value(viewer.refresh))
        .addTransient(DataValuePanelService, value(viewer.values))
        .addTransient(DataPresentationService, value(viewer.presentations));

      registerBootstrapSlot(() => viewer.boolean);
      registerBootstrapSlot(() => viewer.panel);
      registerBootstrapSlot(() => tables.startup);
      registerBootstrapSlot(() => viewer.image);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => viewer.fetchSize);
      registerBootstrapSlot(() => ({
        register: () => tables.header.registerWithApplication(application, binding => registerKeyBindingHandler(ui.registration, binding)),
        load: () => tables.header.load(),
      }));

      registerBootstrapSlot(() => viewer.refresh);
      registerBootstrapSlot(() => viewer.text);
    } else {
      serviceCollection
        .addSingleton(BooleanValuePresentationBootstrap)
        .addSingleton(ImageValuePresentationBootstrap)
        .addSingleton(TextValuePresentationBootstrap)
        .addSingleton(DataValuePanelBootstrap)
        .addSingleton(TableFetchSizeActionBootstrap)
        .addSingleton(TableRefreshActionBootstrap)
        .addSingleton(DataValuePanelService)
        .addSingleton(DataPresentationService)
        .addSingleton(Bootstrap, proxy(BooleanValuePresentationBootstrap))
        .addSingleton(Bootstrap, proxy(DataValuePanelBootstrap))
        .addSingleton(Bootstrap, proxy(DataViewerBootstrap))
        .addSingleton(Bootstrap, proxy(ImageValuePresentationBootstrap))
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(TableFetchSizeActionBootstrap))
        .addSingleton(Bootstrap, proxy(TableHeaderService))
        .addSingleton(Bootstrap, proxy(TableRefreshActionBootstrap))
        .addSingleton(Bootstrap, proxy(TextValuePresentationBootstrap));
    }

    const queries = acquireQueryViewer(services);
    const resultActions = acquireResultActions(services);

    if (resultActions) {
      serviceCollection.addTransient(ResultSetActionComposition, value(resultActions));
    } else {
      serviceCollection.addSingleton(ResultSetActionComposition, resolveResultSetActionComposition);
    }

    if (queries) {
      serviceCollection
        .addTransient(DataViewerSettingsService, value(queries.preferences))
        .addTransient(DataViewerService, value(queries.viewer))
        .addTransient(DataViewerDataChangeConfirmationService, value(queries.confirmation))
        .addTransient(TableViewerStorageService, value(queries.storage));
    } else {
      serviceCollection
        .addSingleton(TableViewerStorageService)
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
        .addSingleton(DataViewerDataChangeConfirmationService);

      serviceCollection.addSingleton(Dependency, proxy(DataViewerSettingsService));
    }

    if (!tables) {
      serviceCollection

        .addSingleton(TableHeaderService)
        .addSingleton(TableFooterMenuService)

        .addSingleton(DataViewerViewService, provider => {
          const [registration] = provider.getServices(ApplicationRegistration);

          return new DataViewerViewService(
            provider.getService(NavigationTabsService),
            registration ? acquireDataViewerViewActions(registration) : undefined,
          );
        })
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
        .addSingleton(DataViewerBootstrap);
    }

    serviceCollection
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
