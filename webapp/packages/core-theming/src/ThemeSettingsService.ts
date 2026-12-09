/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { type SettingsProvider, SettingsProviders, type SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema } from '@cloudbeaver/core-utils';

import { FALLBACK_THEME_ID } from './themes.js';

const settingsSchema = schema.object({
  'core.theming.theme': schema.string().default(FALLBACK_THEME_ID),
});

export type IThemeSettingsSchema = typeof settingsSchema;
export type IThemeSettings = schema.infer<IThemeSettingsSchema>;
export type IThemeSettingsKey = keyof IThemeSettings;

export class ThemeSettingsService {
  get theme(): string {
    return this.settings.getValue('core.theming.theme');
  }
  readonly settings: SettingsProvider<IThemeSettingsSchema>;

  constructor(private readonly settingsProviderService: SettingsProviderService) {
    this.settings = this.settingsProviderService.createSettings(settingsSchema);
  }
}

export class ThemePreferences extends Context.Service<ThemePreferences, { readonly service: Effect.Effect<ThemeSettingsService> }>()(
  '@cloudbeaver/core-theming/ThemePreferences',
) {
  static readonly layer = Layer.effect(
    ThemePreferences,
    Effect.gen(function* makeThemePreferences() {
      const settings = yield* SettingsProviders;
      const service = yield* Effect.cached(Effect.sync(() => new ThemeSettingsService(settings)));

      return ThemePreferences.of({ service });
    }),
  );
}
