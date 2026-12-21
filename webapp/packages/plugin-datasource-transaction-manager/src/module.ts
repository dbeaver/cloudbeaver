/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductConnections, ConnectionOperations, acquireConnectionOperations } from '@cloudbeaver/core-connections/module';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { acquireConnectionSchemas } from '@cloudbeaver/plugin-datasource-context-switch/module';
import { TransactionManagerBootstrap } from './TransactionManagerBootstrap.js';
import { SettingsProviderService } from '@cloudbeaver/core-settings';
import { TransactionManagerSettingsService } from './TransactionManagerSettingsService.js';
import { TransactionLogCountBootstrap } from './TransactionLog/TransactionLogCountBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { TransactionLogCountEventHandler } from './TransactionLog/TransactionLogCountEventHandler.js';

class TransactionSchemas extends Context.Service<TransactionSchemas, NonNullable<ReturnType<typeof acquireConnectionSchemas>>>()(
  'cloudbeaver/TransactionSchemas',
) {}

class Transactions extends Context.Service<Transactions>()('cloudbeaver/Transactions', {
  make: Effect.gen(function* acquireTransactions() {
    const { settings, sessionEvents, effects } = yield* ProductSession;
    const { view, registration, dialogs, notifications, optionsPanel, localization } = yield* ProductUI;
    const { contexts, execution, connectionResource } = yield* ProductConnections;
    const { manager } = yield* ConnectionOperations;
    const schemas = yield* TransactionSchemas;
    const preferences = yield* Effect.acquireRelease(
      Effect.sync(() => new TransactionManagerSettingsService(settings.provider)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    const events = new TransactionLogCountEventHandler(sessionEvents);
    const counts = yield* Effect.acquireRelease(
      Effect.sync(() => new TransactionLogCountBootstrap(effects, contexts, events)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    const bootstrap = new TransactionManagerBootstrap(
      view.menus,
      view.actions,
      schemas,
      execution,
      contexts,
      connectionResource,
      manager,
      optionsPanel,
      notifications,
      dialogs,
      localization,
      preferences,
      effects,
    );

    return {
      preferences,
      events,
      counts,
      bootstrap,
      startup: { register: () => bootstrap.registerWithApplicationRegistration(registration), load: () => bootstrap.load() },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-datasource-transaction-manager',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ui = productUI(services);
    const schemas = acquireConnectionSchemas(services);
    const operations = acquireConnectionOperations(services);

    if (registerBootstrapSlot && services && ui && schemas && operations) {
      const inputs = Context.make(ProductUI, ui).pipe(
        Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
        Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
        Context.add(ConnectionOperations, operations),
        Context.add(TransactionSchemas, schemas),
      );

      const owned = Context.get(ui.registration.acquire(Transactions.layer, inputs), Transactions);
      serviceCollection
        .addTransient(TransactionLogCountEventHandler, value(owned.events))
        .addTransient(TransactionManagerSettingsService, value(owned.preferences))
        .addTransient(TransactionLogCountBootstrap, value(owned.counts))
        .addTransient(TransactionManagerBootstrap, value(owned.bootstrap));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.counts);
      registerBootstrapSlot(() => {
        owned.preferences.register();
        return owned.startup;
      });

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(TransactionLogCountBootstrap))
        .addSingleton(Bootstrap, TransactionManagerBootstrap);
    }

    serviceCollection
      .addSingleton(TransactionLogCountEventHandler)
      .addSingleton(TransactionManagerSettingsService, provider => {
        const service = new TransactionManagerSettingsService(provider.getService(SettingsProviderService));
        service.register();

        return service;
      })
      .addSingleton(TransactionLogCountBootstrap);
  },
});
