/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { TopNavigation } from '@cloudbeaver/plugin-top-app-bar';

import { HolidaysService } from './HolidaysService.js';
import { ChristmasService } from './Christmas/ChristmasService.js';

export class Holidays extends Context.Service<Holidays, HolidaysService>()('@cloudbeaver/plugin-holidays/Holidays') {
  static readonly layer = Layer.effect(Holidays, Effect.map(TopNavigation, navigation => new HolidaysService(navigation)));
}

class ChristmasHoliday extends Context.Service<ChristmasHoliday, Effect.Effect<ChristmasService>>()('@cloudbeaver/plugin-holidays/ChristmasHoliday') {
  static readonly layer = Layer.effect(
    ChristmasHoliday,
    Effect.gen(function* makeChristmasHoliday() {
      const holidays = yield* Holidays;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new ChristmasService(holidays)),
        holiday => Effect.sync(() => {
          if (holiday.isEffectsActive) {
            holiday.stopEffects();
          }
        }),
      ).pipe(Scope.provide(scope)));
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-holidays',
  effectLayer: ChristmasHoliday.layer.pipe(Layer.provideMerge(Holidays.layer), Layer.provide(TopNavigation.layer)),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, proxy(ChristmasService))
      .addSingleton(Bootstrap, proxy(HolidaysService))
      .addSingleton(ChristmasService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ChristmasHoliday)), App))
      .addSingleton(HolidaysService, factory(app => app.getEffectService(Holidays), App));
  },
});
