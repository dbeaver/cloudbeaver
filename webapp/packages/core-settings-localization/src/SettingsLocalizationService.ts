/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable, runInAction } from 'mobx';

import { Disposable } from '@cloudbeaver/core-di';
import { DEFAULT_LOCALE } from '@cloudbeaver/core-localization';
import type { SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema } from '@cloudbeaver/core-utils';

const settingsSchema = schema.object({
  'core.localization.language': schema.string().default(DEFAULT_LOCALE.isoCode),
});

export type ILocalizationSettingsSchema = typeof settingsSchema;
export type ILocalizationSettings = schema.infer<ILocalizationSettingsSchema>;

export class SettingsLocalizationService extends Disposable {
  get language(): string {
    return this.settingsProvider.getValue('core.localization.language');
  }
  get settingsProvider(): SettingsProvider<ILocalizationSettingsSchema> {
    return this.ensureProvider();
  }

  private provider?: SettingsProvider<ILocalizationSettingsSchema>;
  private retired = false;

  constructor(private readonly settingsProviderService: SettingsProviderService) {
    super();

    makeObservable(this, {
      language: computed,
    });
  }

  register(): void {
    if (!this.retired) {
      this.ensureProvider();
    }
  }

  override dispose(): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    this.provider?.dispose();
  }

  async changeLanguage(language: string): Promise<void> {
    const provider = this.settingsProvider;
    this.assertActive();
    provider.setValue('core.localization.language', language);
    this.assertActive();
    await provider.save();
  }

  private ensureProvider(): SettingsProvider<ILocalizationSettingsSchema> {
    if (this.provider) {
      return this.provider;
    }

    this.assertActive();
    return runInAction(() => (this.provider = this.settingsProviderService.createSettings(settingsSchema)));
  }

  private assertActive(): void {
    if (this.retired) {
      throw new Error('Localization settings have been disposed');
    }
  }
}
