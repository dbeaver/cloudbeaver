/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { DataSynchronization, NetworkState, ServerConfiguration, ServerNode } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { ApplicationRouter } from '@cloudbeaver/core-routing';

import { PluginBootstrap } from './PluginBootstrap.js';
import { ServerNodeChangedDialogBootstrap } from './ServerNodeChangedDialog/ServerNodeChangedDialogBootstrap.js';
import { NetworkStateNotificationBootstrap } from './NetworkStateNotification/NetworkStateNotificationBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { DataSynchronizationResolverBootstrap } from './DataSynchronization/DataSynchronizationResolverBootstrap.js';

class RootStartup extends Context.Service<
  RootStartup,
  {
    readonly synchronization: Effect.Effect<DataSynchronizationResolverBootstrap>;
    readonly plugin: PluginBootstrap;
    readonly serverNode: Effect.Effect<ServerNodeChangedDialogBootstrap>;
    readonly locale: LocaleService;
    readonly network: Effect.Effect<NetworkStateNotificationBootstrap>;
  }
>()('@cloudbeaver/plugin-root/RootStartup') {
  static readonly layer = Layer.effect(
    RootStartup,
    Effect.gen(function* makeRootStartup() {
      const notifications = yield* Notifications;
      const configuration = yield* ServerConfiguration;
      const synchronization = yield* DataSynchronization;
      const localization = yield* Localization;
      const network = yield* NetworkState;
      const router = yield* ApplicationRouter;
      const dialogs = yield* CommonDialogs;
      const serverNode = yield* ServerNode;
      const scope = yield* Effect.scope;

      return RootStartup.of({
        synchronization: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.map(notifications.service, service => new DataSynchronizationResolverBootstrap(service, configuration, synchronization.legacy)),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        plugin: new PluginBootstrap(),
        serverNode: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.gen(function* makeServerNodeDialog() {
              const route = yield* router.service;
              const notificationService = yield* notifications.service;
              const node = yield* serverNode;

              return new ServerNodeChangedDialogBootstrap(route, notificationService, dialogs, node);
            }),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
        locale: new LocaleService(localization),
        network: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.map(notifications.service, service => new NetworkStateNotificationBootstrap(service, network)),
            bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
          ).pipe(Scope.provide(scope)),
        ),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-root',
  effectLayer: RootStartup.layer.pipe(
    Layer.provide(Layer.mergeAll(coreRootLayer, notificationsLayer, Localization.layer, ApplicationRouter.layer, CommonDialogs.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(RootStartup).synchronization), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(RootStartup).plugin, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(RootStartup).serverNode), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(RootStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(RootStartup).network), App));
  },
});
