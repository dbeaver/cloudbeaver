/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { AdministrationItems, AdministrationScreen } from '@cloudbeaver/core-administration';
import { administrationScreenLayer } from '@cloudbeaver/core-administration/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';

import { ConnectionsAdministrationTabService } from './ConnectionsAdministrationTabService.js';
import { ConnectionsAdministrationNavService } from './ConnectionsAdministrationNavService.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionsAdministrationServiceBootstrap } from './ConnectionsAdministrationServiceBootstrap.js';

export class ConnectionAdministration extends Context.Service<ConnectionAdministration, {
  readonly tabs: ConnectionsAdministrationTabService;
  readonly navigation: Effect.Effect<ConnectionsAdministrationNavService>;
  readonly startup: ConnectionsAdministrationServiceBootstrap;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-connection-administration/ConnectionAdministration') {
  static readonly layer = Layer.effect(
    ConnectionAdministration,
    Effect.gen(function* makeConnectionAdministration() {
      const items = yield* AdministrationItems;
      const screen = yield* AdministrationScreen;
      const localization = yield* Localization;
      const tabs = new ConnectionsAdministrationTabService(items);

      return ConnectionAdministration.of({
        tabs,
        navigation: yield* Effect.cached(Effect.map(screen, service => new ConnectionsAdministrationNavService(service))),
        startup: new ConnectionsAdministrationServiceBootstrap(tabs),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export const connectionAdministrationLayer = ConnectionAdministration.layer.pipe(Layer.provide(Layer.merge(administrationScreenLayer, Localization.layer)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-administration',
  effectLayer: connectionAdministrationLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionAdministration).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionAdministration).startup, App))
      .addSingleton(ConnectionsAdministrationTabService, factory(app => app.getEffectService(ConnectionAdministration).tabs, App))
      .addSingleton(ConnectionsAdministrationNavService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionAdministration).navigation), App));
  },
});
