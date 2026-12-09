/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { action, makeObservable, observable } from 'mobx';

import { SettingsSource } from '@cloudbeaver/core-settings';
import { getObjectPropertyDefaultValue } from '@cloudbeaver/core-sdk';
import { isNotNullDefined } from '@dbeaver/js-helpers';
import { ServerSettingsData, type ServerSettingsResource } from './ServerSettingsResource.js';

export class ServerDefaultSettingsService extends SettingsSource {
  static readonly acquire = Effect.gen(function* acquireServerSettingsDefaults() {
    const data = yield* ServerSettingsData;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new ServerDefaultSettingsService(data)),
      settings => Effect.sync(() => data.onDataUpdate.removeHandler(settings.onSettingsUpdated)),
    );
  });

  private readonly settings: Map<string, any>;
  private readonly onSettingsUpdated = () => this.refreshDefaults();

  constructor(private readonly serverSettingsResource: ServerSettingsResource) {
    super();
    this.settings = new Map();

    makeObservable<this, 'settings' | 'refreshDefaults'>(this, {
      refreshDefaults: action,
      settings: observable.shallow,
    });

    this.serverSettingsResource.onDataUpdate.addHandler(this.onSettingsUpdated);
  }

  override has(key: string): boolean {
    return this.settings.has(key);
  }

  getValue(key: string): any {
    return this.settings.get(key);
  }

  protected getSnapshot(): any {
    return Object.fromEntries(this.settings);
  }

  private refreshDefaults() {
    this.update(() => {
      this.settings.clear();

      const settings = this.serverSettingsResource.data?.settings || [];

      for (const property of settings) {
        const key = property.id;

        if (!key) {
          continue;
        }

        const defaultValue = getObjectPropertyDefaultValue(property);

        if (isNotNullDefined(defaultValue)) {
          this.settings.set(key, defaultValue);
        }
      }
    });
  }
}

export class ServerSettingsDefaults extends Context.Service<ServerSettingsDefaults, ServerDefaultSettingsService>()(
  '@cloudbeaver/core-root/ServerSettingsDefaults',
) {
  static readonly layer = Layer.effect(ServerSettingsDefaults, ServerDefaultSettingsService.acquire);
}
