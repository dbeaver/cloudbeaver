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
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductView } from '@cloudbeaver/core-view/module';
import { acquireToolsPanel } from '@cloudbeaver/plugin-tools-panel/module';
import { SessionLogHistory } from './Effect/SessionLogHistory.js';
import { SessionLogsEventHandler } from './SessionLogsEventHandler.js';
import { LogViewerService } from './LogViewer/LogViewerService.js';
import { LogViewerBootstrap } from './LogViewer/LogViewerBootstrap.js';
import { LogViewerSettingsService } from './LogViewer/LogViewerSettingsService.js';
import { registerLocale } from './LocaleService.js';

class LogPanel extends Context.Service<LogPanel, NonNullable<ReturnType<typeof acquireToolsPanel>>['panel']>()('cloudbeaver/LogPanel') {}

class LogViewer extends Context.Service<LogViewer>()('cloudbeaver/LogViewer', {
  make: Effect.gen(function* acquireLogViewer() {
    const { sessionEvents, session, effects, settings } = yield* ProductSession;
    const { auth, userResource, userData, configurationStorage } = yield* ProductAuthentication;
    const { menus, actions } = yield* ProductView;
    const panel = yield* LogPanel;
    const preferences = yield* Effect.acquireRelease(
      Effect.sync(() => new LogViewerSettingsService(settings.provider, settings.manager)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    const events = new SessionLogsEventHandler(sessionEvents);
    const history = yield* Effect.acquireRelease(
      Effect.sync(() => new SessionLogHistory(effects, session, userResource, auth, preferences, events)),
      owner => Effect.sync(() => owner.dispose()),
    );

    const viewer = new LogViewerService(userData, panel, preferences, configurationStorage);

    return { preferences, events, history, viewer, bootstrap: new LogViewerBootstrap(panel, menus, actions, viewer, history) };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-log-viewer',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      // Resolve at the original slot so settings definitions retain their order.
      const acquire = () => {
        const tools = acquireToolsPanel(services);

        if (!tools) {
          throw new Error('Missing tools panel');
        }

        const inputs = Context.make(LogPanel, tools.panel).pipe(
          Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
          Context.add(ProductView, Context.getUnsafe(services, ProductView)),
          Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
        );

        return Context.get(registration.acquire(LogViewer.layer, inputs), LogViewer);
      };

      serviceCollection
        .addTransient(LogViewerBootstrap, () => acquire().bootstrap)
        .addTransient(SessionLogsEventHandler, () => acquire().events)
        .addTransient(SessionLogHistory, () => acquire().history)
        .addTransient(LogViewerService, () => acquire().viewer)
        .addTransient(LogViewerSettingsService, () => acquire().preferences);

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => acquire().bootstrap);
      registerBootstrapSlot(() => acquire().preferences);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, LogViewerBootstrap)
        .addSingleton(Bootstrap, proxy(LogViewerSettingsService));
    }

    serviceCollection
      .addSingleton(SessionLogHistory)
      .addSingleton(SessionLogsEventHandler)
      .addSingleton(LogViewerService)
      .addSingleton(LogViewerSettingsService);
  },
});
