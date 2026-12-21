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
import { ApplicationDialogs } from '@cloudbeaver/core-dialogs/module';
import { ProductRouting } from '@cloudbeaver/core-routing/module';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';

import { CoreSessionActionsBootstrap } from './CoreSessionActionsBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { SessionActionsEventHandler } from './SessionActionsEventHandler.js';

class SessionActions extends Context.Service<SessionActions>()('cloudbeaver/SessionActions', {
  make: Effect.gen(function* acquireSessionActions() {
    const { sessionEvents, effects } = yield* ProductSession;
    const { notifications } = yield* ProductEvents;
    const dialogs = yield* ApplicationDialogs;
    const { windows } = yield* ProductRouting;
    const handler = new SessionActionsEventHandler(sessionEvents);
    const bootstrap = yield* Effect.acquireRelease(
      Effect.sync(() => new CoreSessionActionsBootstrap(handler, notifications, dialogs, windows, effects)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    return { handler, bootstrap };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-session-actions',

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
        Context.add(ApplicationDialogs, Context.getUnsafe(services, ApplicationDialogs)),
        Context.add(ProductRouting, Context.getUnsafe(services, ProductRouting)),
      );

      const owned = Context.get(registration.acquire(SessionActions.layer, inputs), SessionActions);
      serviceCollection
        .addTransient(SessionActionsEventHandler, value(owned.handler))
        .addTransient(CoreSessionActionsBootstrap, value(owned.bootstrap));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.bootstrap);

      return;
    }

    serviceCollection.addSingleton(Bootstrap, registerLocale).addSingleton(Bootstrap, CoreSessionActionsBootstrap);

    serviceCollection.addSingleton(SessionActionsEventHandler);
  },
});
