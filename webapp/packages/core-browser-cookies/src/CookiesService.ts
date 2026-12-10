/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { BrowserSettingsService } from '@cloudbeaver/core-browser-settings';

export class CookiesService {
  static readonly inject = [BrowserSettingsService] as const;

  get cookiesEnabled(): boolean {
    return !this.browserSettingsService.disabled;
  }

  constructor(private readonly browserSettingsService: BrowserSettingsService) {}
}
