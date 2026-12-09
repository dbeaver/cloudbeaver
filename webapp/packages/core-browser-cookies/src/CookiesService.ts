/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { BrowserPreferences, type BrowserSettingsService } from '@cloudbeaver/core-browser-settings';

export class CookiesService {
  get cookiesEnabled(): boolean {
    return !this.browserSettingsService.disabled;
  }

  constructor(private readonly browserSettingsService: BrowserSettingsService) {}
}

export class BrowserCookies extends Context.Service<BrowserCookies, Effect.Effect<CookiesService>>()('@cloudbeaver/core-browser-cookies/BrowserCookies') {
  static readonly layer = Layer.effect(
    BrowserCookies,
    Effect.gen(function* makeBrowserCookies() {
      const preferences = yield* BrowserPreferences;

      return yield* Effect.cached(Effect.map(preferences, settings => new CookiesService(settings)));
    }),
  );
}
