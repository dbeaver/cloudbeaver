/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';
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
import { PluginBootstrap } from './PluginBootstrap.js';
import { ServerNodeChangedDialogBootstrap } from './ServerNodeChangedDialog/ServerNodeChangedDialogBootstrap.js';
import { NetworkStateNotificationBootstrap } from './NetworkStateNotification/NetworkStateNotificationBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { DataSynchronizationResolverBootstrap } from './DataSynchronization/DataSynchronizationResolverBootstrap.js';

class ServerNotificationsUI extends Context.Service<ServerNotificationsUI>()('cloudbeaver/ServerNotificationsUI', {
  make: Effect.gen(function* acquireServerNotificationsUI() {
    const { notifications } = yield* ProductEvents;
    const { config, synchronization } = yield* ProductSession;
    const { serverNode, network } = yield* ProductServer;
    const { router } = yield* ProductRouting;
    const dialogs = yield* ApplicationDialogs;
    const sync = new DataSynchronizationResolverBootstrap(notifications, config, synchronization);
    const bootstrap = new PluginBootstrap();
    const node = new ServerNodeChangedDialogBootstrap(router, notifications, dialogs, serverNode);
    const connectivity = new NetworkStateNotificationBootstrap(notifications, network);

    for (const hook of [sync, bootstrap, node, connectivity]) {
      yield* Effect.addFinalizer(() => Effect.sync(() => hook[Symbol.dispose]()));
    }

    return { sync, bootstrap, node, connectivity };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-root',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && services && registration) {
      const inputs = Context.make(ProductEvents, Context.getUnsafe(services, ProductEvents)).pipe(
        Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
        Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
        Context.add(ProductRouting, Context.getUnsafe(services, ProductRouting)),
        Context.add(ApplicationDialogs, Context.getUnsafe(services, ApplicationDialogs)),
      );

      const owned = Context.get(registration.acquire(ServerNotificationsUI.layer, inputs), ServerNotificationsUI);
      serviceCollection
        .addTransient(DataSynchronizationResolverBootstrap, value(owned.sync))
        .addTransient(PluginBootstrap, value(owned.bootstrap))
        .addTransient(ServerNodeChangedDialogBootstrap, value(owned.node))
        .addTransient(NetworkStateNotificationBootstrap, value(owned.connectivity));

      registerBootstrapSlot(() => owned.sync);
      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(() => owned.node);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.connectivity);

      return;
    }

    serviceCollection
      .addSingleton(Bootstrap, DataSynchronizationResolverBootstrap)
      .addSingleton(Bootstrap, PluginBootstrap)
      .addSingleton(Bootstrap, ServerNodeChangedDialogBootstrap)
      .addSingleton(Bootstrap, registerLocale)
      .addSingleton(Bootstrap, NetworkStateNotificationBootstrap);
  },
});
