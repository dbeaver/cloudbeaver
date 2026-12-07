/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable } from 'mobx';

import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { injectable } from '@cloudbeaver/core-di';
import { EditableSettingsSource } from '@cloudbeaver/core-settings';
import { StorageService } from '@cloudbeaver/core-storage';
import { isNull } from '@cloudbeaver/core-utils';

@injectable(() => [UserInfoResource, StorageService])
export class UserSettingsService extends EditableSettingsSource {
  private readonly settings: Map<string, any>;
  private lastConfigurationReceipt: object | null = null;
  private localSettings: Map<string, any>;

  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly storageService: StorageService,
  ) {
    super();
    this.settings = new Map();
    this.localSettings = new Map();

    this.userInfoResource.onDataUpdate.addHandler(this.refreshConfig.bind(this));
    this.userInfoResource.onUserChange.addHandler(this.refreshConfig.bind(this));

    makeObservable<this, 'settings' | 'localSettings'>(this, {
      settings: observable.shallow,
      localSettings: observable,
    });

    this.storageService.registerSettings(
      'user_settings',
      this.localSettings,
      () => new Map(),
      undefined,
      () => this.refreshConfig(),
    );
  }

  override has(key: any): boolean {
    return this.getSource().has(key) || super.has(key);
  }

  isOverrideDefaults(): boolean {
    return this.getSource().size > 0;
  }

  isReadOnly(key: any): boolean {
    return false;
  }

  getValue(key: any): any {
    return this.getSource().get(key);
  }

  override clear(): void {
    this.update(() => {
      super.clear();
      this.settings.clear();
    });
  }

  async save() {
    if (this.userInfoResource.hasAccess()) {
      await this.userInfoResource.updatePreferences(Object.fromEntries(this.changes));
    } else {
      this.update(() => {
        this.changes.forEach((value, key) => {
          this.localSettings.set(key, value);
        });

        this.changes.clear();
      });
    }
  }

  resetChanges() {
    super.clear();
  }

  restoreDefaults() {
    this.resetChanges();

    for (const key of this.getSource().keys()) {
      this.resetValue(key);
    }
  }

  protected getSnapshot() {
    return Object.fromEntries(this.getSource());
  }

  private refreshConfig() {
    this.update(() => {
      if (!this.userInfoResource.hasAccess()) {
        this.clear();
        this.lastConfigurationReceipt = null;

        return;
      }

      const receipt = this.userInfoResource.configurationReceipt;

      if (receipt !== this.lastConfigurationReceipt) {
        this.clear();
        this.localSettings.clear();
        this.lastConfigurationReceipt = receipt;
        const configuration = this.userInfoResource.data.configurationParameters;

        if (configuration && typeof configuration === 'object') {
          for (const [key, value] of Object.entries(configuration)) {
            if (isNull(value)) {
              console.warn(`User settings value is null for key: ${key}. Setting will be ignored.`);
              continue;
            }

            this.settings.set(key, value);
            this.localSettings.set(key, value);
          }
        }
      }
    });
  }

  private getSource() {
    if (this.userInfoResource.hasAccess()) {
      return this.settings;
    }

    return this.localSettings;
  }
}
