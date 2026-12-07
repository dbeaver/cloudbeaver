/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Disposable } from '@cloudbeaver/core-di';
import type { SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema, schemaExtra } from '@cloudbeaver/core-utils';

const defaultSettings = schema.object({
  'plugin.ai-chat.disabled': schemaExtra.stringedBoolean().default(false),
});

export type AIChatSettingsSchema = typeof defaultSettings;
export type AIChatSettings = schema.infer<typeof defaultSettings>;

export class AIChatSettingsService extends Disposable {
  get disabled(): boolean {
    return this.settings.getValue('plugin.ai-chat.disabled');
  }

  get settings(): SettingsProvider<typeof defaultSettings> {
    if (!this.provider) {
      if (this.retired) {
        throw new Error('AI chat settings have been disposed');
      }

      this.provider = this.settingsProviderService.createSettings(defaultSettings);
    }

    return this.provider;
  }

  private provider?: SettingsProvider<typeof defaultSettings>;
  private retired = false;

  constructor(private readonly settingsProviderService: SettingsProviderService) {
    super();
  }

  register(): void {
    if (!this.retired) {
      void this.settings;
    }
  }

  protected override dispose(): void {
    this.retired = true;
    this.provider?.dispose();
  }
}
