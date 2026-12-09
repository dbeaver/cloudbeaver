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

// Keep this key in sync with AIConstants.AI_DEFAULT_CONFIGURATION in Desktop.
const DEFAULT_PROFILE_KEY = 'ai.default.configuration';
const LEGACY_DEFAULT_PROFILE_KEY = 'ai.defaultProfile';
const settingsSchema = schema.object({
  [DEFAULT_PROFILE_KEY]: schema.string().nullable().default(null),
  [LEGACY_DEFAULT_PROFILE_KEY]: schema.string().nullable().default(null),
});

export class AIDefaultProfileService {
  private readonly settings: SettingsProvider<typeof settingsSchema>;
  private savingPromise: Promise<void> | null = null;
  private readonly preloadUser = async () => {
    await this.userInfoResource.load();
  };

  constructor(
    private readonly aiProfilesResource: AIProfilesResource,
    private readonly userInfoResource: UserInfoResource,
    settingsProviderService: SettingsProviderService,
  ) {
    this.settings = settingsProviderService.createSettings(settingsSchema);
    makeObservable<this, 'savingPromise'>(this, {
      savingPromise: observable.ref,
      saving: computed,
      defaultProfileId: computed,
      defaultProfile: computed,
    });

    this.aiProfilesResource.beforeLoad.addHandler(this.preloadUser);
  }

  releaseListeners(): void {
    this.aiProfilesResource.beforeLoad.removeHandler(this.preloadUser);
  }

  get saving(): boolean {
    return this.savingPromise !== null;
  }

  get defaultProfileId(): string | null {
    return this.settings.getValue(DEFAULT_PROFILE_KEY) ?? this.settings.getValue(LEGACY_DEFAULT_PROFILE_KEY);
  }

  async setDefaultProfile(profileId: string | null): Promise<void> {
    if (this.savingPromise) {
      return this.savingPromise;
    }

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
    await Promise.all([this.userInfoResource.load(), this.aiProfilesResource.load(CachedMapAllKey)]);
    return this.defaultProfile;
  }

  private async saveProfile(profileId: string | null): Promise<void> {
    const previous = this.settings.getValue(DEFAULT_PROFILE_KEY);
    const previousLegacy = this.settings.getValue(LEGACY_DEFAULT_PROFILE_KEY);

    if (profileId === null) {
      this.settings.resetValue(DEFAULT_PROFILE_KEY);
    } else {
      this.settings.setValue(DEFAULT_PROFILE_KEY, profileId);
    }

    // Drop the legacy override so clearing the Desktop preference cannot revive it.
    this.settings.resetValue(LEGACY_DEFAULT_PROFILE_KEY);

    try {
      await this.settings.save();
    } catch (exception) {
      this.settings.setValue(DEFAULT_PROFILE_KEY, previous);
      this.settings.setValue(LEGACY_DEFAULT_PROFILE_KEY, previousLegacy);
      throw exception;
    }
  }
}
