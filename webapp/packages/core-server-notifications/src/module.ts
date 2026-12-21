/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { ProductEvents } from '@cloudbeaver/core-events/module';

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { CoreServerNotificationsBootstrap } from './CoreServerNotificationsBootstrap.js';
import { ServerNotificationsEventHandler } from './ServerNotificationsEventHandler.js';

class ServerNotifications extends Context.Service<ServerNotifications>()('cloudbeaver/ServerNotifications', {
  make: Effect.gen(function* acquireServerNotifications() {
    const { sessionEvents, effects } = yield* ProductSession;
    const { notifications } = yield* ProductEvents;
    const handler = new ServerNotificationsEventHandler(sessionEvents);
    const bootstrap = yield* Effect.acquireRelease(
      Effect.sync(() => new CoreServerNotificationsBootstrap(handler, notifications, effects)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    return { handler, bootstrap };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-server-notifications',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const inputs = Context.make(ProductSession, Context.getUnsafe(services, ProductSession)).pipe(
        Context.add(ProductEvents, Context.getUnsafe(services, ProductEvents)),
      );

      const owned = Context.get(registration.acquire(ServerNotifications.layer, inputs), ServerNotifications);
      serviceCollection
        .addTransient(ServerNotificationsEventHandler, value(owned.handler))
        .addTransient(CoreServerNotificationsBootstrap, value(owned.bootstrap));

      registerBootstrapSlot(() => owned.bootstrap);

      return;
    }

    serviceCollection.addSingleton(Bootstrap, CoreServerNotificationsBootstrap);

    serviceCollection.addSingleton(ServerNotificationsEventHandler);
  },
});
