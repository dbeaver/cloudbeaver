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
  'plugin.datasource-transaction-manager.disabled': schemaExtra.stringedBoolean().default(false),
  'plugin.datasource-transaction-manager.allowCommitModeSwitch': schemaExtra.stringedBoolean().default(true),
});

export class TransactionManagerSettingsService extends Disposable {
  get disabled(): boolean {
    return this.settings.getValue('plugin.datasource-transaction-manager.disabled');
  }

  get allowCommitModeSwitch(): boolean {
    return this.settings.getValue('plugin.datasource-transaction-manager.allowCommitModeSwitch');
  }

  get settings(): SettingsProvider<typeof defaultSettings> {
    this.register();

    if (!this.provider) {
      throw new Error('Transaction manager settings are not active');
    }

    return this.provider;
  }

  private provider?: SettingsProvider<typeof defaultSettings>;
  private registering = false;
  private retired = false;

  constructor(private readonly settingsProviderService: SettingsProviderService) {
    super();
  }

  subscribe(listener: () => void): () => void {
    const { onChange } = this.settings;
    const { onResolversChange } = this.settingsProviderService.settingsResolver;
    const invalidate = () => {
      if (!this.retired) {
        listener();
      }
    };

    onChange.addHandler(invalidate);
    onResolversChange.addHandler(invalidate);

    return () => {
      onResolversChange.removeHandler(invalidate);
      onChange.removeHandler(invalidate);
    };
  }

  register(): void {
    if (this.provider || this.registering || this.retired) {
      return;
    }

    this.registering = true;

    try {
      const settings = this.settingsProviderService.createSettings(defaultSettings);

      if (this.retired) {
        settings.dispose();
      } else {
        this.provider = settings;
      }
    } finally {
      this.registering = false;
    }
  }

  protected override dispose(): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    this.provider?.dispose();
  }
}
