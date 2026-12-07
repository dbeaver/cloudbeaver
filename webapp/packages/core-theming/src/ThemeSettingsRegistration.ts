/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { registerThemeSettings, type IThemeSettingsRegistrationInputs } from './ThemeSettingsManagementService.js';

export abstract class ThemeSettingsActivation {
  abstract activate(inputs: IThemeSettingsRegistrationInputs): void;
}

export class ThemeSettingsRegistrationInputs extends Context.Service<ThemeSettingsRegistrationInputs, IThemeSettingsRegistrationInputs>()(
  'cloudbeaver/ThemeSettingsRegistrationInputs',
) {}

export const themeSettingsRegistrationLayer = Layer.effectDiscard(
  Effect.gen(function* acquireThemeSettingsRegistration() {
    const inputs = yield* ThemeSettingsRegistrationInputs;

    yield* Effect.acquireRelease(
      Effect.sync(() => registerThemeSettings(inputs)),
      unregister => Effect.sync(unregister),
    );
  }),
);
