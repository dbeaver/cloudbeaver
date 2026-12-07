/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { computed, makeObservable, observable } from 'mobx';

import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import type { SettingsProvider, SettingsProviderService } from '@cloudbeaver/core-settings';
import { schema } from '@cloudbeaver/core-utils';

import type { AIProfile, AIProfilesResource } from './AIProfilesResource.js';

const DEFAULT_PROFILE_KEY = 'ai.defaultProfile';
const settingsSchema = schema.object({
  [DEFAULT_PROFILE_KEY]: schema.string().nullable().default(null),
});

export class AIDefaultProfileService {
  private provider?: SettingsProvider<typeof settingsSchema>;
  private retired = false;
  private savingPromise: Promise<void> | null = null;

  constructor(
    private readonly aiProfilesResource: AIProfilesResource,
    private readonly userInfoResource: UserInfoResource,
    private readonly settingsProviderService: SettingsProviderService,
  ) {
    makeObservable<this, 'savingPromise'>(this, {
      savingPromise: observable.ref,
      saving: computed,
      defaultProfileId: computed,
      defaultProfile: computed,
    });
  }

  get saving(): boolean {
    return this.savingPromise !== null;
  }

  get defaultProfileId(): string | null {
    return this.settings.getValue(DEFAULT_PROFILE_KEY);
  }

  register(): void {
    if (!this.retired) {
      void this.settings;
    }
  }

  [Symbol.dispose](): void {
    if (!this.retired) {
      this.retired = true;
      this.provider?.dispose();
    }
  }

  async setDefaultProfile(profileId: string | null): Promise<void> {
    if (this.savingPromise) {
      return this.savingPromise;
    }

    this.assertActive();

    try {
      this.savingPromise = this.saveProfile(profileId);
      await this.savingPromise;
    } finally {
      this.savingPromise = null;
    }
  }

  get defaultProfile(): AIProfile | undefined {
    const profileId = this.defaultProfileId;
    return (
      this.aiProfilesResource.values.find(profile => profile.id === profileId) ??
      this.aiProfilesResource.values.find(profile => profile.isDefault) ??
      this.aiProfilesResource.values[0]
    );
  }

  async restoreDefaultProfile(): Promise<AIProfile | undefined> {
    if (this.retired) {
      return;
    }

    await Promise.all([this.userInfoResource.load(), this.aiProfilesResource.load(CachedMapAllKey)]);

    return this.retired ? undefined : this.defaultProfile;
  }

  private get settings(): SettingsProvider<typeof settingsSchema> {
    if (this.provider) {
      return this.provider;
    }

    this.assertActive();

    return (this.provider = this.settingsProviderService.createSettings(settingsSchema));
  }

  private assertActive(): void {
    if (this.retired) {
      throw new Error('Default AI profile settings have been disposed');
    }
  }

  private async saveProfile(profileId: string | null): Promise<void> {
    const settings = this.settings;
    const previous = settings.getValue(DEFAULT_PROFILE_KEY);

    if (profileId === null) {
      settings.resetValue(DEFAULT_PROFILE_KEY);
    } else {
      settings.setValue(DEFAULT_PROFILE_KEY, profileId);
    }

    this.assertActive();

    try {
      await settings.save();
    } catch (exception) {
      if (!this.retired) {
        settings.setValue(DEFAULT_PROFILE_KEY, previous);
      }

      throw exception;
    }
  }
}
