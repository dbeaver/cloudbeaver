/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { AppAuthentication, UserConfigurationPersistence, UserDataRegistry } from '@cloudbeaver/core-authentication';
import { authenticationLayer, userConfigurationPersistenceLayer, userDataLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { SessionData, SessionEvents } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppBottomPanel } from '@cloudbeaver/core-ui';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { ToolsPanel, toolsPanelLayer } from '@cloudbeaver/plugin-tools-panel/module';

import { SessionLogsResource } from './SessionLogsResource.js';
import { SessionLogsEventHandler } from './SessionLogsEventHandler.js';
import { LogViewerService } from './LogViewer/LogViewerService.js';
import { LogViewerBootstrap } from './LogViewer/LogViewerBootstrap.js';
import { LogViewerSettingsService } from './LogViewer/LogViewerSettingsService.js';
import { LocaleService } from './LocaleService.js';

export class SessionLogViewer extends Context.Service<SessionLogViewer, {
  readonly settings: Effect.Effect<LogViewerSettingsService>;
  readonly events: Effect.Effect<SessionLogsEventHandler>;
  readonly resource: Effect.Effect<SessionLogsResource>;
  readonly service: Effect.Effect<LogViewerService>;
  readonly startup: Effect.Effect<LogViewerBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-log-viewer/SessionLogViewer') {
  static readonly layer = Layer.effect(
    SessionLogViewer,
    Effect.gen(function* makeSessionLogViewer() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;
      const source = yield* SessionEvents;
      const graphQL = yield* GraphQLTransport;
      const session = yield* SessionData;
      const auth = yield* AppAuthentication;
      const users = yield* UserDataRegistry;
      const tools = yield* ToolsPanel;
      const panel = yield* AppBottomPanel;
      const persistence = yield* UserConfigurationPersistence;
      const localization = yield* Localization;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const scope = yield* Effect.scope;

      const settings = yield* Effect.cached(Effect.sync(() => new LogViewerSettingsService(providers, catalog)));
      const events = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new SessionLogsEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      ).pipe(Scope.provide(scope)));
      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.gen(function* makeSessionLogsResource() {
          const preferences = yield* settings;
          const handler = yield* events;
          return new SessionLogsResource(graphQL, preferences, session, auth, handler);
        }),
        resource => Effect.sync(() => resource.releaseListeners()),
      ).pipe(Scope.provide(scope)));
      const service = yield* Effect.cached(Effect.gen(function* makeLogViewerService() {
        const userData = yield* users.service;
        const toolsPanel = yield* tools.service;
        const preferences = yield* settings;
        const storage = yield* persistence.storage;
        return new LogViewerService(userData, toolsPanel, preferences, panel, storage);
      }));

      return SessionLogViewer.of({
        settings,
        events,
        resource,
        service,
        startup: yield* Effect.cached(Effect.map(service, viewer => new LogViewerBootstrap(panel, menus, actions, viewer))),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export const sessionLogViewerLayer = SessionLogViewer.layer.pipe(Layer.provide(Layer.mergeAll(
  settingsServicesLayer, coreRootLayer, authenticationLayer, userDataLayer, toolsPanelLayer, AppBottomPanel.layer, userConfigurationPersistenceLayer, Localization.layer, actionsAndMenusLayer,
)));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-log-viewer',
  effectLayer: sessionLogViewerLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(LogViewerSettingsService))
      .addSingleton(Dependency, proxy(SessionLogsResource))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SessionLogViewer).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionLogViewer).startup), App))
      .addSingleton(SessionLogsResource, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionLogViewer).resource), App))
      .addSingleton(SessionLogsEventHandler, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionLogViewer).events), App))
      .addSingleton(LogViewerService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionLogViewer).service), App))
      .addSingleton(LogViewerSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionLogViewer).settings), App));
  },
});
