/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductConnections, acquireConnectionOperations } from '@cloudbeaver/core-connections/module';
import { ProductTransport } from '@cloudbeaver/core-sdk/module';
import { productUI } from '@cloudbeaver/core-ui/module';
import { acquireNavigationTabs } from '@cloudbeaver/plugin-navigation-tabs/module';
import { acquireScriptExport } from '@cloudbeaver/plugin-script-export/module';
import { acquireQueryViewer, acquireResultActions } from '@cloudbeaver/plugin-data-viewer/module';
import type { IDatabaseResultSet } from '@cloudbeaver/plugin-data-viewer';
import { QueryDataSource, type IDataQueryOptions } from './QueryDataSource.js';

import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { registerKeyBindingHandler } from '@cloudbeaver/core-view';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import { SqlQueryService } from './SqlResultTabs/SqlQueryService.js';
import { resolveSqlQueryService } from './SqlResultTabs/sqlQueryServiceRegistration.js';
import { SqlScriptErrorService } from './SqlResultTabs/SqlScriptErrorService.js';
import { SqlResultTabsService } from './SqlResultTabs/SqlResultTabsService.js';
import { SqlQueryResultService } from './SqlResultTabs/SqlQueryResultService.js';
import { OutputMenuBootstrap } from './SqlResultTabs/OutputLogs/OutputMenuBootstrap.js';
import { OutputLogsService } from './SqlResultTabs/OutputLogs/OutputLogsService.js';
import { OutputLogsHistory } from './SqlResultTabs/OutputLogs/OutputLogsHistory.js';
import { OutputLogsEventHandler } from './SqlResultTabs/OutputLogs/OutputLogsEventHandler.js';
import { SqlEditorView } from './SqlEditorView.js';
import { acquireSqlEditorViewActions } from './SqlEditorViewActions.js';
import { SqlEditorSettingsService } from './SqlEditorSettingsService.js';
import { SqlEditorService } from './SqlEditorService.js';
import { SqlEditorModeService } from './SqlEditorModeService.js';
import { SqlEditorGroupTabsBootstrap } from './SqlEditorGroupTabsBootstrap.js';
import { SqlDialectInfoService } from './SqlDialectInfoService.js';
import { SqlDataSourceService } from './SqlDataSource/SqlDataSourceService.js';
import { acquireSqlDataSources, resolveSqlDataSourceService } from './SqlDataSource/sqlDataSourceRegistration.js';
import { LocalStorageSqlDataSourceBootstrap } from './SqlDataSource/LocalStorage/LocalStorageSqlDataSourceBootstrap.js';
import { MenuBootstrap } from './MenuBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { SqlEditorModel } from './SqlEditorModel/SqlEditorModel.js';
import { SqlEditorModelService } from './SqlEditorModel/SqlEditorModelService.js';

import { SqlEditorPermissionService } from './SqlEditorPermissionService.js';

export { acquireSqlDataSources };

class SqlInputs extends Context.Service<
  SqlInputs,
  {
    readonly ui: NonNullable<ReturnType<typeof productUI>>;
    readonly sources: SqlDataSourceService;
    readonly viewer: NonNullable<ReturnType<typeof acquireQueryViewer>>;
    readonly operations: NonNullable<ReturnType<typeof acquireConnectionOperations>>;
    readonly tabs: NavigationTabsService;
    readonly script: NonNullable<ReturnType<typeof acquireScriptExport>>;
    readonly resultActions: NonNullable<ReturnType<typeof acquireResultActions>>;
  }
>()('cloudbeaver/SqlInputs') {}

class SqlWorkspace extends Context.Service<SqlWorkspace>()('cloudbeaver/SqlWorkspace', {
  make: Effect.gen(function* acquireWorkspace() {
    const { ui, sources, viewer, operations, tabs, script, resultActions } = yield* SqlInputs;
    const { registration, dialogs, notifications, view } = ui;
    const { taskEvents, tasks, settings, config, effects, sessionEvents } = yield* ProductSession;
    const server = yield* ProductServer;
    const { userData, storage } = yield* ProductAuthentication;
    const { connectionResource: info, execution, contexts } = yield* ProductConnections;
    const { graphql } = yield* ProductTransport;
    const preferences = new SqlEditorSettingsService(
      settings.provider,
      settings.manager,
      settings.resolver,
      server.transforms,
      server.manager,
      config,
    );

    const permissions = new SqlEditorPermissionService(info, preferences);
    const results = new SqlQueryResultService(viewer.storage);

    const queries = new SqlQueryService(
      () => new QueryDataSource(dialogs, taskEvents, graphql, tasks, resultActions.forOptions<IDataQueryOptions, IDatabaseResultSet>()),
      viewer.storage,
      notifications,
      info,
      execution,
      results,
      viewer.confirmation,
      viewer.viewer,
      sources,
      viewer.preferences,
      permissions,
    );

    const editor = new SqlEditorService(graphql, operations.manager, notifications, execution, contexts, info, sources, preferences, config, queries);
    const models = yield* Effect.acquireRelease(
      Effect.sync(() => new SqlEditorModelService(() => new SqlEditorModel(sources, editor, notifications, preferences))),
      owner => Effect.promise(() => owner.retire()),
    );

    const local = yield* Effect.acquireRelease(
      Effect.sync(() => new LocalStorageSqlDataSourceBootstrap(sources, storage.storage)),
      owner => Effect.promise(() => owner[Symbol.asyncDispose]()),
    );

    const events = new OutputLogsEventHandler(sessionEvents);
    const history = new OutputLogsHistory(effects, contexts, events);
    const output = new OutputLogsService(sources, userData, history);
    const resultTabs = new SqlResultTabsService(queries, results, output);
    const errors = new SqlScriptErrorService(queries, dialogs);
    const groups = new SqlEditorGroupTabsBootstrap(view.actions, view.menus, resultTabs, errors);
    const menu = new MenuBootstrap(view.menus, view.actions, view.bindings, sources, info, preferences, notifications, dialogs, script);
    const outputMenu = new OutputMenuBootstrap(view.actions, view.menus, output, sources, view.bindings);

    for (const owner of [history, errors, groups, menu, outputMenu]) {
      yield* Effect.addFinalizer(() => Effect.sync(() => owner[Symbol.dispose]()));
    }

    return {
      sources,
      preferences,
      permissions,
      results,
      queries,
      editor,
      models,
      local,
      events,
      history,
      output,
      resultTabs,
      errors,
      groups,
      menu,
      outputMenu,
      editorView: new SqlEditorView(tabs, acquireSqlEditorViewActions(registration)),
      modes: new SqlEditorModeService(),
      dialect: new SqlDialectInfoService(effects, notifications),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireSqlWorkspace(services: ApplicationServices): SqlWorkspace['Service'] {
  const ui = productUI(services);
  const sources = acquireSqlDataSources(services);
  const viewer = acquireQueryViewer(services);
  const operations = acquireConnectionOperations(services);
  const tabs = acquireNavigationTabs(services);
  const script = acquireScriptExport(services);
  const resultActions = acquireResultActions(services);

  if (!ui || !sources || !viewer || !operations || !tabs || !script || !resultActions) {
    throw new Error('Missing SQL workspace inputs');
  }

  const inputs = Context.make(SqlInputs, { ui, sources, viewer, operations, tabs, script, resultActions }).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
    Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
    Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
    Context.add(ProductTransport, Context.getUnsafe(services, ProductTransport)),
  );

  return Context.get(ui.registration.acquire(SqlWorkspace.layer, inputs), SqlWorkspace);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    serviceCollection.addTransient(SqlEditorModel);

    const ui = productUI(services);

    if (registerBootstrapSlot && ui && services) {
      const owned = acquireSqlWorkspace(services);
      serviceCollection
        .addTransient(SqlDataSourceService, value(owned.sources))
        .addTransient(SqlEditorSettingsService, value(owned.preferences))
        .addTransient(SqlEditorPermissionService, value(owned.permissions))
        .addTransient(SqlQueryResultService, value(owned.results))
        .addTransient(SqlQueryService, value(owned.queries))
        .addTransient(SqlEditorService, value(owned.editor))
        .addTransient(SqlEditorModelService, value(owned.models))
        .addTransient(LocalStorageSqlDataSourceBootstrap, value(owned.local))
        .addTransient(OutputLogsEventHandler, value(owned.events))
        .addTransient(OutputLogsHistory, value(owned.history))
        .addTransient(OutputLogsService, value(owned.output))
        .addTransient(SqlResultTabsService, value(owned.resultTabs))
        .addTransient(SqlScriptErrorService, value(owned.errors))
        .addTransient(SqlEditorGroupTabsBootstrap, value(owned.groups))
        .addTransient(MenuBootstrap, value(owned.menu))
        .addTransient(OutputMenuBootstrap, value(owned.outputMenu))
        .addTransient(SqlEditorView, value(owned.editorView))
        .addTransient(SqlEditorModeService, value(owned.modes))
        .addTransient(SqlDialectInfoService, value(owned.dialect));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.local);

      for (const name of ['menu', 'outputMenu'] as const) {
        registerBootstrapSlot(() => {
          const hook = owned[name];
          return { register: () => hook.register(binding => registerKeyBindingHandler(ui.registration, binding)), load: () => hook.load() };
        });
      }

      registerBootstrapSlot(() => owned.history);
      registerBootstrapSlot(() => owned.groups);

      return;
    } else {
      serviceCollection
        .addSingleton(SqlEditorModelService)
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(LocalStorageSqlDataSourceBootstrap))
        .addSingleton(Bootstrap, proxy(MenuBootstrap))
        .addSingleton(Bootstrap, proxy(OutputMenuBootstrap))
        .addSingleton(Bootstrap, proxy(OutputLogsHistory))
        .addSingleton(Bootstrap, proxy(SqlEditorGroupTabsBootstrap));
    }

    serviceCollection
      .addSingleton(SqlQueryService, resolveSqlQueryService)
      .addSingleton(SqlScriptErrorService)
      .addSingleton(SqlResultTabsService)
      .addSingleton(SqlQueryResultService)
      .addSingleton(OutputMenuBootstrap)
      .addSingleton(OutputLogsService)
      .addSingleton(OutputLogsHistory)
      .addSingleton(OutputLogsEventHandler)
      .addSingleton(SqlEditorView, provider => {
        const [registration] = provider.getServices(ApplicationRegistration);

        return new SqlEditorView(provider.getService(NavigationTabsService), registration ? acquireSqlEditorViewActions(registration) : undefined);
      })
      .addSingleton(SqlEditorSettingsService)
      .addSingleton(SqlEditorService)
      .addSingleton(SqlEditorModeService)
      .addSingleton(SqlEditorGroupTabsBootstrap)
      .addSingleton(SqlDialectInfoService)
      .addSingleton(SqlDataSourceService, resolveSqlDataSourceService)
      .addSingleton(LocalStorageSqlDataSourceBootstrap)
      .addSingleton(MenuBootstrap)
      .addSingleton(SqlEditorPermissionService);
  },
});
