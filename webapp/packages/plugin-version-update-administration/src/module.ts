/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { UserConfigurationPersistence, UserDataRegistry } from '@cloudbeaver/core-authentication';
import { userConfigurationPersistenceLayer, userDataLayer } from '@cloudbeaver/core-authentication/module';
import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ApplicationPermissions } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { VersionUpdates, versionUpdatesLayer } from '@cloudbeaver/core-version-update/module';
import { AdministrationTopAppBar } from '@cloudbeaver/plugin-administration';
import { AdministrationProductInfo, administrationProductInfoLayer } from '@cloudbeaver/plugin-product-information-administration/module';

import { PluginBootstrap } from './PluginBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { PatchBannerService } from './PatchBannerService.js';

class PatchBannerState extends Context.Service<PatchBannerState, Effect.Effect<PatchBannerService>>()(
  '@cloudbeaver/plugin-version-update-administration/PatchBannerState',
) {
  static readonly layer = Layer.effect(
    PatchBannerState,
    Effect.gen(function* makePatchBannerState() {
      const users = yield* UserDataRegistry;
      const persistence = yield* UserConfigurationPersistence;
      const updates = yield* VersionUpdates;

      return yield* Effect.cached(Effect.gen(function* makePatchBannerService() {
        const userData = yield* users.service;
        const storage = yield* persistence.storage;
        const versionUpdates = yield* updates;

        return new PatchBannerService(userData, storage, versionUpdates);
      }));
    }),
  );
}

class VersionAdministrationStartup extends Context.Service<
  VersionAdministrationStartup,
  { readonly plugin: Effect.Effect<PluginBootstrap>; readonly locale: LocaleService }
>()('@cloudbeaver/plugin-version-update-administration/VersionAdministrationStartup') {
  static readonly layer = Layer.effect(
    VersionAdministrationStartup,
    Effect.gen(function* makeVersionAdministrationStartup() {
      const updates = yield* VersionUpdates;
      const info = yield* AdministrationProductInfo;
      const topBar = yield* AdministrationTopAppBar;
      const permissions = yield* ApplicationPermissions;
      const localization = yield* Localization;

      return VersionAdministrationStartup.of({
        plugin: yield* Effect.cached(Effect.gen(function* makeVersionAdministrationBootstrap() {
          const versionUpdates = yield* updates;
          const productInfo = yield* info;

          return new PluginBootstrap(versionUpdates, productInfo, topBar, permissions.legacy);
        })),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-version-update-administration',
  effectLayer: Layer.merge(VersionAdministrationStartup.layer, PatchBannerState.layer).pipe(
    Layer.provide(Layer.mergeAll(
      userConfigurationPersistenceLayer,
      userDataLayer,
      versionUpdatesLayer,
      administrationProductInfoLayer,
      AdministrationTopAppBar.layer,
      coreRootLayer,
      Localization.layer,
    )),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(VersionAdministrationStartup).plugin), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(VersionAdministrationStartup).locale, App))
      .addSingleton(PatchBannerService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(PatchBannerState)), App));
  },
});
