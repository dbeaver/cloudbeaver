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
  'plugin.data-viewer-references.disabled': schemaExtra.stringedBoolean().default(false),
});

export type DataViewerReferencesSettingsSchema = typeof defaultSettings;
export type DataViewerReferencesSettings = schema.infer<typeof defaultSettings>;

export class DataViewerReferencesSettingsService extends Disposable {
  get disabled(): boolean {
    return this.settings.getValue('plugin.data-viewer-references.disabled');
  }

  readonly settings: SettingsProvider<typeof defaultSettings>;

  constructor(settingsProviderService: SettingsProviderService) {
    super();
    this.settings = settingsProviderService.createSettings(defaultSettings);
  }

  protected override dispose(): void {
    this.settings.dispose();
  }
}
