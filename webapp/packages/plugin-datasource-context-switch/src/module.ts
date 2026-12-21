/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { acquireProjectConnectionList } from '@cloudbeaver/core-connections';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { acquireConnectionOperations, ProductConnections } from '@cloudbeaver/core-connections/module';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductProjects } from '@cloudbeaver/core-projects/module';
import { productUI } from '@cloudbeaver/core-ui/module';
import { acquireNavigationTabs } from '@cloudbeaver/plugin-navigation-tabs/module';
import { Context, Effect, Layer } from 'effect';

import { PluginBootstrap } from './PluginBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { ConnectionSchemaManagerService } from './ConnectionSchemaManager/ConnectionSchemaManagerService.js';
import { ConnectionSchemaManagerBootstrap } from './ConnectionSchemaManager/ConnectionSchemaManagerBootstrap.js';

class SchemaInputs extends Context.Service<SchemaInputs, ConstructorParameters<typeof ConnectionSchemaManagerService>>()(
  'cloudbeaver/SchemaInputs',
) {}

class ApplicationSchemas extends Context.Service<ApplicationSchemas, ConnectionSchemaManagerService>()('cloudbeaver/ApplicationSchemas') {
  static readonly layer = Layer.effect(
    this,
    Effect.map(SchemaInputs, inputs => new ConnectionSchemaManagerService(...inputs)),
  );
}

export function acquireConnectionSchemas(services?: ApplicationServices): ConnectionSchemaManagerService | undefined {
  const ui = productUI(services);
  const tabs = acquireNavigationTabs(services);
  const operations = acquireConnectionOperations(services);

  if (!services || !ui || !tabs || !operations) {
    return undefined;
  }

  const { connectionResource, catalog } = Context.getUnsafe(services, ProductConnections);
  const inputs = SchemaInputs.of([tabs, connectionResource, operations.manager, catalog, ui.notifications]);

  return Context.get(ui.registration.acquire(ApplicationSchemas.layer, Context.make(SchemaInputs, inputs)), ApplicationSchemas);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-datasource-context-switch',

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
      const { connectionResource } = Context.getUnsafe(services, ProductConnections);
      const { auth } = Context.getUnsafe(services, ProductAuthentication);
      const { projects } = Context.getUnsafe(services, ProductProjects);
      const service = new ConnectionSchemaManagerBootstrap(
        connectionResource,
        schemas,
        operations.manager,
        ui.optionsPanel,
        auth,
        operations.containers,
        ui.view.menus,
        operations.preferences,
        ui.localization,
        projects,
      );

      ui.registration.acquire(Layer.effectDiscard(Effect.addFinalizer(() => Effect.sync(() => service[Symbol.dispose]()))), Context.empty());
      serviceCollection.addTransient(ConnectionSchemaManagerService, value(schemas)).addTransient(ConnectionSchemaManagerBootstrap, value(service));
      const readProjectConnections = acquireProjectConnectionList(ui.registration, connectionResource);
      registerBootstrapSlot(() => ({
        register: () => service.registerWithProjectInventory(readProjectConnections, () => readProjectConnections().length > 0),
        load: () => service.load(),
      }));

      registerBootstrapSlot(() => new PluginBootstrap());
      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, proxy(ConnectionSchemaManagerBootstrap))
        .addSingleton(Bootstrap, PluginBootstrap)
        .addSingleton(Bootstrap, registerLocale);
    }

    serviceCollection.addSingleton(ConnectionSchemaManagerBootstrap).addSingleton(ConnectionSchemaManagerService);
  },
});
