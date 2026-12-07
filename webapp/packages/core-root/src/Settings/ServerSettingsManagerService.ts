/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable, observable, runInAction } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { type ISettingDescription, type SettingsDescriptionGetter } from '@cloudbeaver/core-settings';
import { type ILoadableState } from '@cloudbeaver/core-utils';

import { ServerSettingsCatalogBootstrap } from '../Effect/compatibility/ServerSettingsCatalogBootstrap.js';

@injectable(() => [ServerSettingsCatalogBootstrap])
export class ServerSettingsManagerService {
  readonly loaders: ReadonlyArray<ILoadableState>;

  get providedSettings(): Set<string> {
    return new Set(this.settings.map(setting => setting.key as string));
  }

  private settings: readonly ISettingDescription<any>[] = [];

  constructor(catalog: ServerSettingsCatalogBootstrap) {
    this.loaders = [catalog.loader];
    makeObservable<this, 'settings' | 'providedSettings'>(this, {
      settings: observable.ref,
      providedSettings: computed,
    });
  }

  getSettingsGetter<T>(): SettingsDescriptionGetter<T> {
    return () => this.settings;
  }

  acceptPresentation(settings: readonly ISettingDescription<any>[]): void {
    runInAction(() => {
      this.settings = settings;
    });
  }
}
