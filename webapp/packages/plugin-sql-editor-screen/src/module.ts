/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { ApplicationScreens } from '@cloudbeaver/core-routing';
import { screenServicesLayer } from '@cloudbeaver/core-routing/module';
import { CoreSettingsResolver, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { Actions, KeyBindings, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { SqlDataSources } from '@cloudbeaver/plugin-sql-editor';

import { PluginBootstrap } from './PluginBootstrap.js';
import { SqlEditorScreenSettingsService } from './SqlEditorScreenSettingsService.js';
import { SqlEditorScreenBootstrap } from './Screen/SqlEditorScreenBootstrap.js';
import { SqlEditorScreenService } from './Screen/SqlEditorScreenService.js';
import { LocaleService } from './LocaleService.js';

export class SqlEditorScreenPreferences extends Context.Service<SqlEditorScreenPreferences, Effect.Effect<SqlEditorScreenSettingsService>>()(
  '@cloudbeaver/plugin-sql-editor-screen/SqlEditorScreenPreferences',
) {
  static readonly layer = Layer.effect(
    SqlEditorScreenPreferences,
    Effect.gen(function* makeSqlEditorScreenPreferences() {
      const providers = yield* SettingsProviders;
      const resolver = yield* CoreSettingsResolver;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.sync(() => new SqlEditorScreenSettingsService(providers, resolver)),
          settings => Effect.sync(() => settings.releaseResolver()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export class SqlEditorScreenNavigation extends Context.Service<SqlEditorScreenNavigation, Effect.Effect<SqlEditorScreenService>>()(
  '@cloudbeaver/plugin-sql-editor-screen/SqlEditorScreenNavigation',
) {
  static readonly layer = Layer.effect(
    SqlEditorScreenNavigation,
    Effect.gen(function* makeSqlEditorScreenNavigation() {
      const screens = yield* ApplicationScreens;
      const preferences = yield* SqlEditorScreenPreferences;

      return yield* Effect.cached(
        Effect.gen(function* makeSqlEditorScreenService() {
          const screenService = yield* screens.service;
          const settings = yield* preferences;

          return new SqlEditorScreenService(screenService, settings);
        }),
      );
    }),
  );
}

export const sqlEditorScreenLayer = SqlEditorScreenNavigation.layer.pipe(
  Layer.provideMerge(SqlEditorScreenPreferences.layer),
  Layer.provide(Layer.merge(screenServicesLayer, settingsServicesLayer)),
);

class SqlEditorScreenStartup extends Context.Service<
  SqlEditorScreenStartup,
  { readonly locale: LocaleService; readonly plugin: Effect.Effect<PluginBootstrap>; readonly screen: Effect.Effect<SqlEditorScreenBootstrap> }
>()('@cloudbeaver/plugin-sql-editor-screen/SqlEditorScreenStartup') {
  static readonly layer = Layer.effect(
    SqlEditorScreenStartup,
    Effect.gen(function* makeSqlEditorScreenStartup() {
      const localization = yield* Localization;
      const actions = yield* Actions;
      const bindings = yield* KeyBindings;
      const editorScreen = yield* SqlEditorScreenNavigation;
      const notifications = yield* Notifications;
      const menus = yield* Menus;
      const sources = yield* SqlDataSources;
      const preferences = yield* SqlEditorScreenPreferences;
      const screens = yield* ApplicationScreens;

      return SqlEditorScreenStartup.of({
        locale: new LocaleService(localization),
        plugin: yield* Effect.cached(
          Effect.gen(function* makePluginBootstrap() {
            const screen = yield* editorScreen;
            const notificationService = yield* notifications.service;
            const settings = yield* preferences;

            return new PluginBootstrap(actions, bindings, screen, notificationService, menus, sources, settings);
          }),
        ),
        screen: yield* Effect.cached(
          Effect.gen(function* makeSqlEditorScreenBootstrap() {
            const screenService = yield* screens.service;
            const screen = yield* editorScreen;

            return new SqlEditorScreenBootstrap(screenService, screen);
          }),
        ),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-screen',
  effectLayer: SqlEditorScreenStartup.layer.pipe(
    Layer.provideMerge(sqlEditorScreenLayer),
    Layer.provide(Layer.mergeAll(Localization.layer, actionsAndMenusLayer, notificationsLayer, SqlDataSources.layer, screenServicesLayer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(SqlEditorScreenSettingsService))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SqlEditorScreenStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorScreenStartup).plugin), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorScreenStartup).screen), App))
      .addSingleton(SqlEditorScreenSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorScreenPreferences)), App))
      .addSingleton(SqlEditorScreenService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SqlEditorScreenNavigation)), App));
  },
});
