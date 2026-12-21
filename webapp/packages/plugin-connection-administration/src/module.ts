/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { acquireAdministrationScreen } from '@cloudbeaver/core-administration/module';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';

import { ConnectionsAdministrationTabService } from './ConnectionsAdministrationTabService.js';
import { ConnectionsAdministrationNavService } from './ConnectionsAdministrationNavService.js';
import { registerLocale } from './LocaleService.js';
import { ConnectionsAdministrationServiceBootstrap } from './ConnectionsAdministrationServiceBootstrap.js';

import { Context, Effect, Layer } from 'effect';

class ConnectionTabs extends Context.Service<ConnectionTabs, ConnectionsAdministrationTabService>()('cloudbeaver/ConnectionTabs') {}

class AdministrationItems extends Context.Service<AdministrationItems, NonNullable<ReturnType<typeof acquireAdministrationScreen>>['service']>()(
  'cloudbeaver/ConnectionAdministrationItems',
) {}

const tabsLayer = Layer.effect(
  ConnectionTabs,
  Effect.map(AdministrationItems, items => new ConnectionsAdministrationTabService(items)),
);

export function acquireConnectionTabs(services?: ApplicationServices): ConnectionsAdministrationTabService | undefined {
  const admin = acquireAdministrationScreen(services);
  return admin && Context.get(admin.registration.acquire(tabsLayer, Context.make(AdministrationItems, admin.service)), ConnectionTabs);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-administration',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const tabs = acquireConnectionTabs(services);

    if (registerBootstrapSlot && tabs) {
      serviceCollection.addTransient(ConnectionsAdministrationTabService, value(tabs)).addSingleton(ConnectionsAdministrationNavService);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => new ConnectionsAdministrationServiceBootstrap(tabs));

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, ConnectionsAdministrationServiceBootstrap);
    }

    serviceCollection.addSingleton(ConnectionsAdministrationTabService).addSingleton(ConnectionsAdministrationNavService);
  },
});
