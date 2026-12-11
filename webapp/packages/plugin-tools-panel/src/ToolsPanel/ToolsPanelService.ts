/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { computed, makeObservable } from 'mobx';

import { ToolsPanelSettingsService } from '../ToolsPanelSettingsService.js';

export class ToolsPanelService {
  private readonly toolsPanelSettingsService = inject(ToolsPanelSettingsService);

  get disabled(): boolean {
    return this.toolsPanelSettingsService.disabled;
  }

  constructor() {
    makeObservable(this, {
      disabled: computed,
    });
  }
}
