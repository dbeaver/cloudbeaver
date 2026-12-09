/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ConnectionInfo } from '@cloudbeaver/core-connections';
import { connectionInfoLayer } from '@cloudbeaver/core-connections/module';
import { App, Bootstrap, factory, IServiceProvider, LegacyServices, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ActiveProjects } from '@cloudbeaver/core-projects';
import { activeProjectsLayer } from '@cloudbeaver/core-projects/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { AppOptionsPanel } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { ConnectionPreferencesBootstrap } from './ConnectionPreferencesBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { ConnectionPreferencesPanelService } from './ConnectionPreferencesPanelService.js';
import { ConnectionPreferencesFormService } from './ConnectionPreferencesForm/ConnectionPreferencesFormService.js';
import { ConnectionPreferencesFormState } from './ConnectionPreferencesForm/ConnectionPreferencesFormState.js';
import { ConnectionPreferencesInfoTabService } from './ConnectionPreferencesForm/ConnectionPreferencesFormInfo/ConnectionPreferencesInfoTabService.js';
import { ConnectionPreferencesInfoResource } from './ConnectionPreferencesForm/ConnectionPreferencesFormInfo/ConnectionPreferencesInfoResource.js';

export class ConnectionPreferenceForms extends Context.Service<ConnectionPreferenceForms, {
  readonly locale: LocaleService;
  readonly menu: Effect.Effect<ConnectionPreferencesBootstrap>;
  readonly infoTab: Effect.Effect<ConnectionPreferencesInfoTabService>;
  readonly panel: Effect.Effect<ConnectionPreferencesPanelService>;
  readonly form: Effect.Effect<ConnectionPreferencesFormService>;
  readonly info: Effect.Effect<ConnectionPreferencesInfoResource>;
}>()('@cloudbeaver/plugin-connection-preferences/ConnectionPreferenceForms') {
  static readonly layer = Layer.effect(
    ConnectionPreferenceForms,
    Effect.gen(function* makeConnectionPreferenceForms() {
      const localization = yield* Localization;
      const notifications = yield* Notifications;
      const options = yield* AppOptionsPanel;
      const projects = yield* ActiveProjects;
      const graphQL = yield* GraphQLTransport;
      const connections = yield* ConnectionInfo;
      const actions = yield* Actions;
      const menus = yield* Menus;
      const legacy = yield* LegacyServices;
      const scope = yield* Effect.scope;

      const form = yield* Effect.cached(Effect.map(notifications.service, service => new ConnectionPreferencesFormService(localization, service)));
      const panel = yield* Effect.cached(Effect.acquireRelease(
        Effect.gen(function* makeConnectionPreferencesPanel() {
          const optionsPanel = yield* options.service;
          const formService = yield* form;
          return new ConnectionPreferencesPanelService(
            optionsPanel,
            config => new ConnectionPreferencesFormState(legacy.getService(IServiceProvider), formService, config),
          );
        }),
        service => Effect.promise(() => service.release()),
      ).pipe(Scope.provide(scope)));

      return ConnectionPreferenceForms.of({
        locale: new LocaleService(localization),
        menu: yield* Effect.cached(Effect.map(panel, service => new ConnectionPreferencesBootstrap(actions, menus, service))),
        infoTab: yield* Effect.cached(Effect.map(form, service => new ConnectionPreferencesInfoTabService(service))),
        panel,
        form,
        info: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeConnectionPreferencesInfo() {
            const activeProjects = yield* projects.service;
            const resource = yield* connections.resource;
            return new ConnectionPreferencesInfoResource(activeProjects, graphQL, resource);
          }),
          resource => Effect.sync(() => resource.releaseListeners()),
        ).pipe(Scope.provide(scope))),
      });
    }),
  );
}

export const connectionPreferenceFormsLayer = ConnectionPreferenceForms.layer.pipe(Layer.provide(Layer.mergeAll(
  Localization.layer, notificationsLayer, optionsPanelLayer, activeProjectsLayer, GraphQLTransport.layer, connectionInfoLayer, actionsAndMenusLayer,
)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-preferences',
  effectLayer: connectionPreferenceFormsLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConnectionPreferenceForms).locale, App))
      .addSingleton(Bootstrap, proxy(ConnectionPreferencesBootstrap))
      .addSingleton(Bootstrap, proxy(ConnectionPreferencesInfoTabService))
      .addSingleton(ConnectionPreferencesInfoTabService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionPreferenceForms).infoTab), App))
      .addSingleton(ConnectionPreferencesBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionPreferenceForms).menu), App))
      .addSingleton(ConnectionPreferencesPanelService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionPreferenceForms).panel), App))
      .addSingleton(ConnectionPreferencesFormService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionPreferenceForms).form), App))
      .addSingleton(ConnectionPreferencesInfoResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ConnectionPreferenceForms).info), App));
  },
});
