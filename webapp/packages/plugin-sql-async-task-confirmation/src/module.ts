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
import { ApplicationDialogs } from '@cloudbeaver/core-dialogs/module';

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { registerLocale } from './LocaleService.js';
import { SqlQueryAsyncTaskConfirmationBootstrap } from './SqlQueryAsyncTaskConfirmationBootstrap.js';

class SqlQueryAsyncTaskConfirmation extends Context.Service<SqlQueryAsyncTaskConfirmation>()('cloudbeaver/SqlQueryAsyncTaskConfirmation', {
  make: Effect.gen(function* acquireSqlQueryAsyncTaskConfirmation() {
    const { tasks, taskEvents } = yield* ProductSession;
    const dialogs = yield* ApplicationDialogs;
    const bootstrap = yield* Effect.acquireRelease(
      Effect.sync(() => new SqlQueryAsyncTaskConfirmationBootstrap(tasks, dialogs, taskEvents)),
      owner => Effect.promise(() => owner[Symbol.asyncDispose]()),
    );

    return { bootstrap };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-async-task-confirmation',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const inputs = Context.make(ProductSession, Context.getUnsafe(services, ProductSession)).pipe(
        Context.add(ApplicationDialogs, Context.getUnsafe(services, ApplicationDialogs)),
      );

      const owned = Context.get(registration.acquire(SqlQueryAsyncTaskConfirmation.layer, inputs), SqlQueryAsyncTaskConfirmation);
      serviceCollection.addTransient(SqlQueryAsyncTaskConfirmationBootstrap, value(owned.bootstrap));
      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(registerLocale);

      return;
    }

    serviceCollection.addSingleton(Bootstrap, SqlQueryAsyncTaskConfirmationBootstrap).addSingleton(Bootstrap, registerLocale);
  },
});
