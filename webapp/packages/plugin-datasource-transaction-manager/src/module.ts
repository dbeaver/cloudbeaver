/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ConnectionExecutionContexts, ConnectionInfo, ConnectionManagement, ExecutionContextCache } from '@cloudbeaver/core-connections';
import { connectionExecutionContextsLayer, connectionInfoLayer, connectionManagementLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { SessionEvents } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppOptionsPanel } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { ConnectionSchemaSelection, connectionSchemaSelectionLayer } from '@cloudbeaver/plugin-datasource-context-switch/module';

import { TransactionManagerBootstrap } from './TransactionManagerBootstrap.js';
import { TransactionManagerSettingsService } from './TransactionManagerSettingsService.js';
import { TransactionManagerService } from './TransactionManagerService.js';
import { TransactionLogCountResource } from './TransactionLog/TransactionLogCountResource.js';
import { LocaleService } from './LocaleService.js';
import { TransactionLogCountEventHandler } from './TransactionLog/TransactionLogCountEventHandler.js';

export class TransactionLogCounts extends Context.Service<TransactionLogCounts, {
  readonly events: Effect.Effect<TransactionLogCountEventHandler>;
  readonly resource: Effect.Effect<TransactionLogCountResource>;
}>()('@cloudbeaver/plugin-datasource-transaction-manager/TransactionLogCounts') {
  static readonly layer = Layer.effect(
    TransactionLogCounts,
    Effect.gen(function* makeTransactionLogCounts() {
      const source = yield* SessionEvents;
      const graphQL = yield* GraphQLTransport;
      const scope = yield* Effect.scope;

      const events = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new TransactionLogCountEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      ).pipe(Scope.provide(scope)));

      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.map(events, handler => new TransactionLogCountResource(graphQL, handler)),
        resource => Effect.sync(() => resource.releaseListeners()),
      ).pipe(Scope.provide(scope)));

      return TransactionLogCounts.of({ events, resource });
    }),
  );
}

export const transactionLogCountsLayer = TransactionLogCounts.layer.pipe(Layer.provide(coreRootLayer));

export class TransactionManagement extends Context.Service<TransactionManagement, {
  readonly settings: Effect.Effect<TransactionManagerSettingsService>;
  readonly service: Effect.Effect<TransactionManagerService>;
}>()('@cloudbeaver/plugin-datasource-transaction-manager/TransactionManagement') {
  static readonly layer = Layer.effect(
    TransactionManagement,
    Effect.gen(function* makeTransactionManagement() {
      const providers = yield* SettingsProviders;
      const selection = yield* ConnectionSchemaSelection;
      const contexts = yield* ConnectionExecutionContexts;

      return TransactionManagement.of({
        settings: yield* Effect.cached(Effect.sync(() => new TransactionManagerSettingsService(providers))),
        service: yield* Effect.cached(Effect.gen(function* makeTransactionManagerService() {
          const schema = yield* selection;
          const execution = yield* contexts.service;
          return new TransactionManagerService(schema, execution);
        })),
      });
    }),
  );
}

export const transactionManagementLayer = TransactionManagement.layer.pipe(
  Layer.provide(Layer.mergeAll(settingsServicesLayer, connectionSchemaSelectionLayer, connectionExecutionContextsLayer)),
);

class TransactionManagerStartup extends Context.Service<TransactionManagerStartup, {
  readonly locale: LocaleService;
  readonly plugin: Effect.Effect<TransactionManagerBootstrap>;
}>()('@cloudbeaver/plugin-datasource-transaction-manager/TransactionManagerStartup') {
  static readonly layer = Layer.effect(
    TransactionManagerStartup,
    Effect.gen(function* makeTransactionManagerStartup() {
      const localization = yield* Localization;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const selection = yield* ConnectionSchemaSelection;
      const executionContexts = yield* ConnectionExecutionContexts;
      const cache = yield* ExecutionContextCache;
      const info = yield* ConnectionInfo;
      const management = yield* ConnectionManagement;
      const options = yield* AppOptionsPanel;
      const notifications = yield* Notifications;
      const dialogs = yield* CommonDialogs;
      const transactions = yield* TransactionManagement;
      const counts = yield* TransactionLogCounts;
      const scope = yield* Effect.scope;

      return TransactionManagerStartup.of({
        locale: new LocaleService(localization),
        plugin: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeTransactionManagerBootstrap() {
            const schema = yield* selection;
            const contexts = yield* executionContexts.service;
            const contextCache = yield* cache.resource;
            const connections = yield* info.resource;
            const manager = yield* management.service;
            const panel = yield* options.service;
            const notificationService = yield* notifications.service;
            const settings = yield* transactions.settings;
            const resource = yield* counts.resource;

            return new TransactionManagerBootstrap(
              menus, actions, schema, contexts, contextCache, connections, manager, panel, notificationService, dialogs, localization, settings, resource,
            );
          }),
          bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
        ).pipe(Scope.provide(scope))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-datasource-transaction-manager',
  effectLayer: TransactionManagerStartup.layer.pipe(
    Layer.provideMerge(Layer.merge(transactionManagementLayer, transactionLogCountsLayer)),
    Layer.provide(Layer.mergeAll(
      Localization.layer, actionsAndMenusLayer, connectionSchemaSelectionLayer, connectionExecutionContextsLayer, connectionInfoLayer, connectionManagementLayer, optionsPanelLayer, notificationsLayer, CommonDialogs.layer,
    )),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(TransactionManagerSettingsService))
      .addSingleton(Dependency, proxy(TransactionLogCountResource))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(TransactionManagerStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TransactionManagerStartup).plugin), App))
      .addSingleton(TransactionLogCountEventHandler, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TransactionLogCounts).events), App))
      .addSingleton(TransactionManagerSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TransactionManagement).settings), App))
      .addSingleton(TransactionManagerService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TransactionManagement).service), App))
      .addSingleton(TransactionLogCountResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(TransactionLogCounts).resource), App));
  },
});
