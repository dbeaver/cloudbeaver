/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap } from '@cloudbeaver/core-di';
import { ROOT_SETTINGS_LAYER, SettingsManagerService, SettingsResolverService } from '@cloudbeaver/core-settings';

import { ServerSettingsManagerService } from './Settings/ServerSettingsManagerService.js';
import { ServerDefaultSettingsService } from './Settings/ServerDefaultSettingsService.js';
import { SERVER_SETTINGS_LAYER, ServerSettingsService } from './Settings/ServerSettingsService.js';

export class RootBootstrap extends Bootstrap {
  static readonly inject = [
    SettingsResolverService,
    ServerSettingsService,
    SettingsManagerService,
    ServerSettingsManagerService,
    ServerDefaultSettingsService,
  ] as const;

  constructor(
    private readonly settingsResolverService: SettingsResolverService,
    private readonly serverSettingsService: ServerSettingsService,
    private readonly settingsManagerService: SettingsManagerService,
    private readonly serverSettingsManagerService: ServerSettingsManagerService,
    private readonly serverDefaultSettingsService: ServerDefaultSettingsService,
  ) {
    super();
  }

  override register(): void {
    this.settingsManagerService.registerSettings(this.serverSettingsManagerService.getSettingsGetter(), this.serverSettingsManagerService.loaders);
    this.settingsResolverService.addResolver(SERVER_SETTINGS_LAYER, this.serverSettingsService);
    this.settingsResolverService.addResolver(ROOT_SETTINGS_LAYER, this.serverDefaultSettingsService);
  }
}
