/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { productUI } from '@cloudbeaver/core-ui/module';
import { ProductConnections, acquireConnectionOperations } from '@cloudbeaver/core-connections/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductNavigation } from '@cloudbeaver/core-navigation-tree/module';
import { acquireSqlWorkspace } from '@cloudbeaver/plugin-sql-editor/module';
import { acquireNavigationTabs } from '@cloudbeaver/plugin-navigation-tabs/module';

import { ConnectionInfoResource } from '@cloudbeaver/core-connections';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionActionService } from '@cloudbeaver/core-root';

import { ActionService, MenuService, resolveActiveViewReader } from '@cloudbeaver/core-view';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import { SqlDataSourceService, SqlEditorService, SqlEditorSettingsService } from '@cloudbeaver/plugin-sql-editor';

import { SqlEditorTabService } from './SqlEditorTabService.js';
import { SqlEditorNavigatorService } from './SqlEditorNavigatorService.js';
import { SqlEditorBootstrap } from './SqlEditorBootstrap.js';
import { registerLocale } from './LocaleService.js';

class EditorNavigationInputs extends Context.Service<
  EditorNavigationInputs,
  {
    readonly ui: NonNullable<ReturnType<typeof productUI>>;
    readonly tabs: NavigationTabsService;
    readonly operations: NonNullable<ReturnType<typeof acquireConnectionOperations>>;
    readonly workspace: ReturnType<typeof acquireSqlWorkspace>;
  }
>()('cloudbeaver/EditorNavigationInputs') {}

class EditorNavigation extends Context.Service<EditorNavigation>()('cloudbeaver/EditorNavigation', {
  make: Effect.gen(function* acquireEditorNavigation() {
    const { ui, tabs, operations, workspace } = yield* EditorNavigationInputs;
    const { editor, queries, models, preferences, sources, resultTabs } = workspace;
    const { connectionResource: info, execution, contexts } = yield* ProductConnections;
    const { actions } = yield* ProductSession;
    const { navTreeResource } = yield* ProductNavigation;
    const tab = new SqlEditorTabService(
      tabs,
      ui.notifications,
      editor,
      resultTabs,
      execution,
      contexts,
      info,
      navTreeResource,
      sources,
      operations.manager,
      operations.containers,
      ui.dialogs,
      models,
      queries,
    );

    yield* Effect.addFinalizer(() => Effect.sync(() => tab[Symbol.dispose]()));
    const navigator = new SqlEditorNavigatorService(tabs, ui.notifications, tab, resultTabs, info, ui.navigation, sources, queries);
    const bootstrap = new SqlEditorBootstrap(
      navigator,
      tabs,
      ui.view.view,
      ui.view.actions,
      ui.view.menus,
      actions,
      ui.dialogs,
      tab,
      sources,
      info,
      editor,
      ui.localization,
      preferences,
    );

    yield* Effect.addFinalizer(() => Effect.sync(() => bootstrap[Symbol.dispose]()));

    return {
      tab,
      navigator,
      bootstrap,
      workspace,
      tabs,
      operations,
      tabHook: { register: () => tab.registerWithApplicationRegistration(ui.registration), load: () => tab.load() },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireEditorNavigation(services: ApplicationServices): EditorNavigation['Service'] {
  const ui = productUI(services);
  const tabs = acquireNavigationTabs(services);
  const operations = acquireConnectionOperations(services);

  if (!ui || !tabs || !operations) {
    throw new Error('Missing editor navigation inputs');
  }

  const workspace = acquireSqlWorkspace(services);
  const inputs = Context.make(EditorNavigationInputs, { ui, tabs, operations, workspace }).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
    Context.add(ProductNavigation, Context.getUnsafe(services, ProductNavigation)),
  );

  return Context.get(ui.registration.acquire(EditorNavigation.layer, inputs), EditorNavigation);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-navigation-tab',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    if (registerBootstrapSlot && services && productUI(services)) {
      const owned = acquireEditorNavigation(services);
      serviceCollection
        .addTransient(SqlEditorTabService, value(owned.tab))
        .addTransient(SqlEditorNavigatorService, value(owned.navigator))
        .addTransient(SqlEditorBootstrap, value(owned.bootstrap));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(() => owned.tabHook);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(SqlEditorBootstrap))
        .addSingleton(Bootstrap, proxy(SqlEditorTabService));
    }

    serviceCollection
      .addSingleton(SqlEditorTabService)
      .addSingleton(
        SqlEditorBootstrap,
        provider =>
          new SqlEditorBootstrap(
            provider.getService(SqlEditorNavigatorService),
            provider.getService(NavigationTabsService),
            resolveActiveViewReader(provider),
            provider.getService(ActionService),
            provider.getService(MenuService),
            provider.getService(SessionActionService),
            provider.getService(CommonDialogService),
            provider.getService(SqlEditorTabService),
            provider.getService(SqlDataSourceService),
            provider.getService(ConnectionInfoResource),
            provider.getService(SqlEditorService),
            provider.getService(LocalizationService),
            provider.getService(SqlEditorSettingsService),
          ),
      )
      .addSingleton(SqlEditorNavigatorService);
  },
});
