/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { SessionEvents, SessionStateResource } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';

import { CoreServerNotificationsBootstrap } from './CoreServerNotificationsBootstrap.js';
import { ServerNotificationsEventHandler } from './ServerNotificationsEventHandler.js';

export class ServerNotificationEvents extends Context.Service<ServerNotificationEvents, Effect.Effect<ServerNotificationsEventHandler>>()(
  '@cloudbeaver/core-server-notifications/ServerNotificationEvents',
) {
  static readonly layer = Layer.effect(
    ServerNotificationEvents,
    Effect.gen(function* makeServerNotificationEvents() {
      const source = yield* SessionEvents;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.sync(() => new ServerNotificationsEventHandler(source)),
          handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

class ServerNotificationsStartup extends Context.Service<ServerNotificationsStartup, Effect.Effect<CoreServerNotificationsBootstrap>>()(
  '@cloudbeaver/core-server-notifications/ServerNotificationsStartup',
) {
  static readonly layer = Layer.effect(
    ServerNotificationsStartup,
    Effect.gen(function* makeServerNotificationsStartup() {
      const events = yield* ServerNotificationEvents;
      const notifications = yield* Notifications;
      const session = yield* SessionStateResource;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.gen(function* makeServerNotificationsBootstrap() {
            const handler = yield* events;
            const service = yield* notifications.service;

            return new CoreServerNotificationsBootstrap(handler, service, session);
          }),
          bootstrap => Effect.sync(() => bootstrap.releaseSubscription()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-server-notifications',
  effectLayer: ServerNotificationsStartup.layer.pipe(
    Layer.provideMerge(ServerNotificationEvents.layer),
    Layer.provide(Layer.merge(coreRootLayer, notificationsLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ServerNotificationsStartup)), App))
      .addSingleton(ServerNotificationsEventHandler, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ServerNotificationEvents)), App));
  },
});
