/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import type { IEditableSettingsSource } from '@cloudbeaver/core-settings';
import { TabsContainer } from '@cloudbeaver/core-ui';

export interface IAdministrationSettingsOptions {
  source: IEditableSettingsSource;
  accessor: string[];
}

export class SettingsAdministrationService {
  readonly tabsContainer: TabsContainer<void, IAdministrationSettingsOptions>;
  constructor() {
    this.tabsContainer = new TabsContainer('layer');
  }
}

export class AdministrationSettingsTabs extends Context.Service<AdministrationSettingsTabs, SettingsAdministrationService>()(
  '@cloudbeaver/plugin-settings-administration/AdministrationSettingsTabs',
) {
  static readonly layer = Layer.sync(AdministrationSettingsTabs, () => new SettingsAdministrationService());
}
