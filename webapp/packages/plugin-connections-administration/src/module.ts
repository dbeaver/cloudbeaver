/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { AdministrationScreen } from '@cloudbeaver/core-administration';
import { administrationScreenLayer } from '@cloudbeaver/core-administration/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ProjectCatalog } from '@cloudbeaver/core-projects';
import { projectCatalogLayer } from '@cloudbeaver/core-projects/module';
import { ApplicationPermissions, SessionPermissions } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { ConnectionForms, connectionFormsLayer } from '@cloudbeaver/plugin-connections/module';

import { ConnectionFormAccessTabBootstrap } from './ConnectionFormAccess/ConnectionFormAccessTabBootstrap.js';
import { LocaleService } from './LocaleService.js';

class ConnectionsAdministrationStartup extends Context.Service<ConnectionsAdministrationStartup, {
  readonly locale: LocaleService;
  readonly access: Effect.Effect<ConnectionFormAccessTabBootstrap>;
}>()('@cloudbeaver/plugin-connections-administration/ConnectionsAdministrationStartup') {
  static readonly layer = Layer.effect(
    ConnectionsAdministrationStartup,
    Effect.gen(function* makeConnectionsAdministrationStartup() {
      const localization = yield* Localization;
      const forms = yield* ConnectionForms;
      const administration = yield* AdministrationScreen;
      const sessionPermissions = yield* SessionPermissions;
      const permissions = yield* ApplicationPermissions;
      const projects = yield* ProjectCatalog;

      return ConnectionsAdministrationStartup.of({
        locale: new LocaleService(localization),
        access: yield* Effect.cached(Effect.gen(function* makeConnectionFormAccessTab() {
          const form = yield* forms;
          const screen = yield* administration;
          return new ConnectionFormAccessTabBootstrap(form, screen, sessionPermissions, permissions.legacy, projects);
        })),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connections-administration',
  effectLayer: ConnectionsAdministrationStartup.layer.pipe(
    Layer.provide(Layer.mergeAll(Localization.layer, connectionFormsLayer, administrationScreenLayer, coreRootLayer, projectCatalogLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionsAdministrationStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionsAdministrationStartup).access), App));
  },
});
