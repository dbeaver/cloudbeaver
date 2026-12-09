/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { Bootstrap } from '@cloudbeaver/core-di';
import { Localization, type LocalizationService } from '@cloudbeaver/core-localization';

export class LocaleService extends Bootstrap {
  constructor(private readonly localizationService: LocalizationService) {
    super();

    this.localizationService.addProvider(this.provider.bind(this));
  }

  private async provider(locale: string) {
    switch (locale) {
      case 'de':
        return (await import('./locales/de.js')).default;
      case 'pl':
        return (await import('./locales/pl.js')).default;
      case 'ja':
        return (await import('./locales/ja.js')).default;
      case 'ko':
        return (await import('./locales/ko.js')).default;
      case 'pt_BR':
        return (await import('./locales/pt_BR.js')).default;
      case 'ro':
        return (await import('./locales/ro.js')).default;
      case 'es':
        return (await import('./locales/es.js')).default;
      case 'tw':
        return (await import('./locales/tw.js')).default;
      case 'uk':
        return (await import('./locales/uk.js')).default;
      case 'ar':
        return (await import('./locales/ar.js')).default;
      case 'ru':
        return (await import('./locales/ru.js')).default;
      case 'it':
        return (await import('./locales/it.js')).default;
      case 'zh':
        return (await import('./locales/zh.js')).default;
      case 'fr':
        return (await import('./locales/fr.js')).default;
      case 'vi':
        return (await import('./locales/vi.js')).default;
      case 'en':
      default:
        return (await import('./locales/en.js')).default;
    }
  }
}

export class ScriptExportLocale extends Context.Service<ScriptExportLocale, Effect.Effect<LocaleService>>()(
  '@cloudbeaver/plugin-script-export/ScriptExportLocale',
) {
  static readonly layer = Layer.effect(
    ScriptExportLocale,
    Effect.gen(function* makeScriptExportLocale() {
      const localization = yield* Localization;

      // This constructor adds a provider, so defer it to bootstrap resolution.
      return yield* Effect.cached(Effect.sync(() => new LocaleService(localization)));
    }),
  );
}
