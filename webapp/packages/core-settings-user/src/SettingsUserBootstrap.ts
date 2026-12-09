/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap } from '@cloudbeaver/core-di';
import { SESSION_SETTINGS_LAYER } from '@cloudbeaver/core-root';
import type { UserSettingsResolverService } from '@cloudbeaver/core-settings';

import type { UserSettingsService } from './UserSettingsService.js';

export class SettingsUserBootstrap extends Bootstrap {
  constructor(
    private readonly userSettingsResolverService: UserSettingsResolverService,
    private readonly userSettingsService: UserSettingsService,
  ) {
    super();
  }

  override register(): void {
    this.userSettingsResolverService.addResolver(SESSION_SETTINGS_LAYER, this.userSettingsService);
  }

  releaseResolver(): void {
    this.userSettingsResolverService.removeResolver(SESSION_SETTINGS_LAYER, this.userSettingsService);
  }
}
