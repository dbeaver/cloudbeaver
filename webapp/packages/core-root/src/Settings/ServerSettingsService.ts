/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable, toJS } from 'mobx';
import { Effect } from 'effect';

import { injectable } from '@cloudbeaver/core-di';
import { PRODUCT_SETTINGS_LAYER } from '@cloudbeaver/core-product';
import { createSettingsLayer, SettingsSource, type IEditableSettingsSource } from '@cloudbeaver/core-settings';

import { EAdminPermission } from '../EAdminPermission.js';
import { ServerConfigResource } from '../ServerConfigResource.js';
import { SessionPermissionsResource } from '../SessionPermissionsResource.js';
import type { ConfigurationSession } from '../ServerConfiguration/compatibility/ConfigurationSession.js';
import { ProductSettingsDraft } from './ProductSettingsDraft.js';
import { ProductSettingsSource } from './ProductSettingsSource.js';

export const SERVER_SETTINGS_LAYER = createSettingsLayer(PRODUCT_SETTINGS_LAYER, 'server');

@injectable(() => [ServerConfigResource, SessionPermissionsResource])
export class ServerSettingsService extends SettingsSource implements IEditableSettingsSource {
  private settings: Readonly<Record<string, unknown>> = {};

  constructor(
    readonly serverConfigResource: ServerConfigResource,
    private readonly sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super();
    makeObservable<this, 'settings'>(this, { settings: observable.ref });
    this.serverConfigResource.onDataUpdate.addHandler(() =>
      this.update(() => {
        const configuration = this.serverConfigResource.data?.productConfiguration;
        this.settings = configuration && typeof configuration === 'object' ? toJS(configuration) : {};
      }),
    );
    this.serverConfigResource.onDataReset.addHandler(() =>
      this.update(() => {
        this.settings = {};
      }),
    );
  }

  createDraft(session: ConfigurationSession) {
    return Effect.flatMap(ProductSettingsDraft.make(session), draft => ProductSettingsSource.make(draft, this));
  }

  createStandaloneDraft(session: ConfigurationSession): ReturnType<ServerSettingsService['createDraft']> {
    return Effect.flatMap(ProductSettingsDraft.make(session, true), draft => ProductSettingsSource.make(draft, this));
  }

  has(key: string): boolean {
    return Object.hasOwn(this.settings, key);
  }
  getValue(key: string): unknown {
    return Object.hasOwn(this.settings, key) ? this.settings[key] : undefined;
  }
  getEditedValue(key: string): unknown {
    return this.getValue(key);
  }
  isEdited(): boolean {
    return false;
  }
  isReadOnly(_key: string): boolean {
    void _key;
    return !this.serverConfigResource.configurationMode && !this.sessionPermissionsResource.has(EAdminPermission.admin);
  }
  isOverrideDefaults(): boolean {
    return Object.keys(this.settings).length > 0;
  }
  clear(): void {}
  setValue(_key: string, _value: unknown): never {
    void _key;
    void _value;
    throw new Error('Product settings edits require a local source');
  }
  resetValue(_key: string): never {
    void _key;
    throw new Error('Product settings edits require a local source');
  }
  save(): Promise<void> {
    return Promise.reject(new Error('Product settings edits require a local source'));
  }
  protected getSnapshot(): Record<string, unknown> {
    return { ...this.settings };
  }
}
