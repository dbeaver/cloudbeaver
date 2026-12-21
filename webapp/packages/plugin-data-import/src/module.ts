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
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductConnections } from '@cloudbeaver/core-connections/module';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';
import { productUI, ProductUI } from '@cloudbeaver/core-ui/module';
import { registerLocale } from './LocaleService.js';
import { DataImportService } from './DataImportService.js';
import { DataImportSettingsService } from './DataImportSettingsService.js';
import { DataImportBootstrap } from './DataImportBootstrap.js';

// force registration after export plugin
import '@cloudbeaver/plugin-data-export';

class DataImport extends Context.Service<DataImport>()('cloudbeaver/DataImport', {
  make: Effect.gen(function* acquireImport() {
    const { settings, tasks, effects } = yield* ProductSession;
    const { grants } = yield* ProductServer;
    const { connectionResource } = yield* ProductConnections;
    const { dialogs, notifications, view } = yield* ProductUI;
    const preferences = yield* Effect.acquireRelease(
      Effect.sync(() => new DataImportSettingsService(settings.provider, settings.manager, settings.resolver)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    const service = new DataImportService(preferences, notifications, tasks, grants, effects);

    return { preferences, service, bootstrap: new DataImportBootstrap(view.menus, view.actions, dialogs, service, connectionResource) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireDataImport(services?: ApplicationServices): DataImport['Service'] | undefined {
  const ui = productUI(services);

  if (!ui || !services) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(
    Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
    Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
    Context.add(ProductConnections, Context.getUnsafe(services, ProductConnections)),
  );

  return Context.get(ui.registration.acquire(DataImport.layer, inputs), DataImport);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-import',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owned = acquireDataImport(services);

    if (registerBootstrapSlot && owned) {
      serviceCollection
        .addTransient(DataImportBootstrap, value(owned.bootstrap))
        .addTransient(DataImportService, value(owned.service))
        .addTransient(DataImportSettingsService, value(owned.preferences));

      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, DataImportBootstrap).addSingleton(Bootstrap, registerLocale);
    }

    serviceCollection.addSingleton(DataImportService).addSingleton(DataImportSettingsService);
  },
});
