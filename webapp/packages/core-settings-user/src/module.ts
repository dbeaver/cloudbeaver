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
import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { UserSettingsResolver } from '@cloudbeaver/core-settings';
import { AppStorage } from '@cloudbeaver/core-storage';
import { appStorageLayer } from '@cloudbeaver/core-storage/module';

import { SettingsUserBootstrap } from './SettingsUserBootstrap.js';
import { UserSettingsService } from './UserSettingsService.js';
import { LocaleService } from './LocaleService.js';

export class UserPreferences extends Context.Service<UserPreferences, Effect.Effect<UserSettingsService>>()('@cloudbeaver/core-settings-user/UserPreferences') {
  static readonly layer = Layer.effect(
    UserPreferences,
    Effect.gen(function* makeUserPreferences() {
      const user = yield* ActiveUser;
      const storage = yield* AppStorage;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.map(storage.service, service => new UserSettingsService(user, service)),
          settings => Effect.sync(() => settings.releaseListeners()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export const userPreferencesLayer = UserPreferences.layer.pipe(Layer.provide(Layer.merge(authenticationLayer, appStorageLayer)));

class UserSettingsStartup extends Context.Service<
  UserSettingsStartup,
  { readonly locale: LocaleService; readonly settings: Effect.Effect<SettingsUserBootstrap> }
>()('@cloudbeaver/core-settings-user/UserSettingsStartup') {
  static readonly layer = Layer.effect(
    UserSettingsStartup,
    Effect.gen(function* makeUserSettingsStartup() {
      const localization = yield* Localization;
      const resolver = yield* UserSettingsResolver;
      const preferences = yield* UserPreferences;
      const scope = yield* Effect.scope;

      return UserSettingsStartup.of({
        locale: new LocaleService(localization),
        settings: yield* Effect.cached(
          Effect.acquireRelease(
            Effect.map(preferences, settings => new SettingsUserBootstrap(resolver, settings)),
            bootstrap => Effect.sync(() => bootstrap.releaseResolver()),
          ).pipe(Scope.provide(scope)),
        ),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-settings-user',
  effectLayer: UserSettingsStartup.layer.pipe(
    Layer.provideMerge(userPreferencesLayer),
    Layer.provide(Layer.merge(Localization.layer, UserSettingsResolver.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(UserSettingsStartup).locale, App))
      .addSingleton(Bootstrap, proxy(SettingsUserBootstrap))
      .addSingleton(SettingsUserBootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserSettingsStartup).settings), App))
      .addSingleton(UserSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(UserPreferences)), App));
  },
});
