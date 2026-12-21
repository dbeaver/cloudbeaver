/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { TopNavigation } from '@cloudbeaver/plugin-top-app-bar/module';
import { HolidaysService } from './HolidaysService.js';
import { ChristmasService } from './Christmas/ChristmasService.js';

class HolidayCalendar extends Context.Service<HolidayCalendar>()('cloudbeaver/HolidayCalendar', {
  make: Effect.gen(function* calendar() {
    const top = yield* TopNavigation;
    const holidays = new HolidaysService(top);
    const christmas = yield* Effect.acquireRelease(
      Effect.sync(() => new ChristmasService(holidays)),
      owner => Effect.sync(() => owner[Symbol.dispose]()),
    );

    return { holidays, christmas };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(TopNavigation.layer));
}

export function acquireHolidays(services?: ApplicationServices): HolidayCalendar['Service'] | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

  if (!registration) {
    return undefined;
  }

  return Context.get(registration.acquire(HolidayCalendar.layer, Context.empty()), HolidayCalendar);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-holidays',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const calendar = acquireHolidays(services);

    if (registerBootstrapSlot && calendar) {
      const { holidays, christmas } = calendar;
      serviceCollection.addTransient(ChristmasService, value(christmas)).addTransient(HolidaysService, value(holidays));
      registerBootstrapSlot(() => christmas);
      registerBootstrapSlot(() => holidays);

      return;
    } else {
      serviceCollection.addSingleton(Bootstrap, proxy(ChristmasService)).addSingleton(Bootstrap, proxy(HolidaysService));
    }

    serviceCollection.addSingleton(ChristmasService).addSingleton(HolidaysService);
  },
});
