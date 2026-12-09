/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { action, makeObservable, observable } from 'mobx';

import { PRODUCT_SETTINGS_LAYER } from '@cloudbeaver/core-product';
import { createSettingsLayer, EditableSettingsSource } from '@cloudbeaver/core-settings';

import { EAdminPermission } from '../EAdminPermission.js';
import { type ServerConfigResource, ServerConfiguration } from '../ServerConfigResource.js';
import { SessionPermissions, type SessionPermissionsResource } from '../SessionPermissionsResource.js';

export const SERVER_SETTINGS_LAYER = createSettingsLayer(PRODUCT_SETTINGS_LAYER, 'server');

export class ServerSettingsService extends EditableSettingsSource {
  static readonly acquire = Effect.gen(function* acquireServerSettings() {
    const config = yield* ServerConfiguration;
    const permissions = yield* SessionPermissions;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new ServerSettingsService(config, permissions)),
      settings => Effect.sync(() => config.onDataUpdate.removeHandler(settings.onConfigUpdated)),
    );
  });

  private readonly settings: Map<string, any>;
  private lastConfig: any;
  private readonly onConfigUpdated = () => this.refreshConfig();

  constructor(
    readonly serverConfigResource: ServerConfigResource,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super();
    this.lastConfig = null;
    this.settings = new Map();
    makeObservable<this, 'settings' | 'refreshConfig'>(this, {
      refreshConfig: action,
      settings: observable.shallow,
    });

    this.serverConfigResource.onDataUpdate.addHandler(this.onConfigUpdated);
  }

  override has(key: any): boolean {
    return this.settings.has(key) || super.has(key);
  }

  isOverrideDefaults(): boolean {
    return this.settings.size > 0;
  }

  isReadOnly(key: any): boolean {
    return !this.serverConfigResource.configurationMode && !this.sessionPermissionsResource.has(EAdminPermission.admin);
  }

  getValue(key: any): any {
    return this.settings.get(key);
  }

  async save() {
    await this.serverConfigResource.updateProductConfiguration(this.getChanges());
  }

  getChanges(): Record<string, unknown> {
    return Object.fromEntries(this.changes);
  }

  protected getSnapshot() {
    return Object.fromEntries(this.settings);
  }

  restoreDefaults() {
    this.update(() => {
      this.clear();

      for (const key of this.settings.keys()) {
        this.resetValue(key);
      }
    });
  }

  private refreshConfig() {
    this.update(() => {
      this.clear();
      this.settings.clear();

      if (!this.serverConfigResource.data) {
        this.lastConfig = null;
        return;
      }

      if (this.serverConfigResource.data.productConfiguration !== this.lastConfig) {
        this.lastConfig = this.serverConfigResource.data.productConfiguration;

        if (this.lastConfig && typeof this.lastConfig === 'object') {
          for (const [key, value] of Object.entries(this.lastConfig)) {
            this.settings.set(key, value);
          }
        }
      }
    });
  }
}

export class ServerSettingsOverrides extends Context.Service<ServerSettingsOverrides, ServerSettingsService>()(
  '@cloudbeaver/core-root/ServerSettingsOverrides',
) {
  static readonly layer = Layer.effect(ServerSettingsOverrides, ServerSettingsService.acquire);
}
