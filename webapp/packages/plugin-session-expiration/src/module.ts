/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { ActiveUser } from '@cloudbeaver/core-authentication';
import { authenticationLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ServerConfiguration, SessionExpiration, SessionStateResource } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { ApplicationRouter } from '@cloudbeaver/core-routing';
import { GraphQLTransport } from '@cloudbeaver/core-sdk';

import { SessionExpireWarningDialogBootstrap } from './SessionExpireWarningDialog/SessionExpireWarningDialogBootstrap.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { SessionExpiredDialogBootstrap } from './SessionExpireDialog/SessionExpiredDialogBootstrap.js';
import { LocaleService } from './LocaleService.js';

class SessionExpirationStartup extends Context.Service<SessionExpirationStartup, {
  readonly locale: LocaleService;
  readonly warning: Effect.Effect<SessionExpireWarningDialogBootstrap>;
  readonly plugin: PluginBootstrap;
  readonly expired: Effect.Effect<SessionExpiredDialogBootstrap>;
}>()('@cloudbeaver/plugin-session-expiration/SessionExpirationStartup') {
  static readonly layer = Layer.effect(
    SessionExpirationStartup,
    Effect.gen(function* makeSessionExpirationStartup() {
      const localization = yield* Localization;
      const dialogs = yield* CommonDialogs;
      const expiration = yield* SessionExpiration;
      const config = yield* ServerConfiguration;
      const session = yield* SessionStateResource;
      const user = yield* ActiveUser;
      const graphQL = yield* GraphQLTransport;
      const router = yield* ApplicationRouter;
      const notifications = yield* Notifications;
      const scope = yield* Effect.scope;

      return SessionExpirationStartup.of({
        locale: new LocaleService(localization),
        warning: yield* Effect.cached(Effect.acquireRelease(
          Effect.sync(() => new SessionExpireWarningDialogBootstrap(dialogs, expiration, config, session, user, graphQL)),
          bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
        ).pipe(Scope.provide(scope))),
        plugin: new PluginBootstrap(),
        expired: yield* Effect.cached(Effect.acquireRelease(
          Effect.gen(function* makeExpiredDialog() {
            const route = yield* router.service;
            const notificationService = yield* notifications.service;
            return new SessionExpiredDialogBootstrap(route, notificationService, dialogs, expiration);
          }),
          bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
        ).pipe(Scope.provide(scope))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-session-expiration',
  effectLayer: SessionExpirationStartup.layer.pipe(
    Layer.provide(Layer.mergeAll(Localization.layer, CommonDialogs.layer, coreRootLayer, authenticationLayer, ApplicationRouter.layer, notificationsLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SessionExpirationStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionExpirationStartup).warning), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SessionExpirationStartup).plugin, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionExpirationStartup).expired), App));
  },
});
