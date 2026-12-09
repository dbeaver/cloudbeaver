/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { SessionStateResource } from '@cloudbeaver/core-root';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { LocalizationPreferences, localizationPreferencesLayer } from '@cloudbeaver/core-settings-localization/module';

import { SessionLocalizationBootstrap } from './SessionLocalizationBootstrap.js';

class SessionLocalizationStartup extends Context.Service<SessionLocalizationStartup, Effect.Effect<SessionLocalizationBootstrap>>()(
  '@cloudbeaver/core-session-localization/SessionLocalizationStartup',
) {
  static readonly layer = Layer.effect(
    SessionLocalizationStartup,
    Effect.gen(function* makeSessionLocalizationStartup() {
      const session = yield* SessionStateResource;
      const localization = yield* Localization;
      const preferences = yield* LocalizationPreferences;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.map(preferences, settings => new SessionLocalizationBootstrap(session, localization, settings)),
          bootstrap => Effect.sync(() => bootstrap.releaseListeners()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-session-localization',
  effectLayer: SessionLocalizationStartup.layer.pipe(Layer.provide(Layer.mergeAll(coreRootLayer, Localization.layer, localizationPreferencesLayer))),

  configure: serviceCollection => {
    serviceCollection.addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionLocalizationStartup)), App));
  },
});
