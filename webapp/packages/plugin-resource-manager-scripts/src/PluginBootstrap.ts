/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ResourceManagerPanelService } from '@cloudbeaver/plugin-navigation-tree-rm';

import { ResourceManagerScriptsSettingsService } from './ResourceManagerScriptsSettingsService.js';
import { SCRIPTS_TYPE_ID } from './SCRIPTS_TYPE_ID.js';

@injectable(() => [ResourceManagerPanelService, ResourceManagerScriptsSettingsService])
export class PluginBootstrap extends Bootstrap {
  constructor(
    private readonly resourceManagerPanelService: ResourceManagerPanelService,
    private readonly resourceManagerScriptsSettingsService: ResourceManagerScriptsSettingsService,
  ) {
    super();
  }

  override register(): void {
    this.resourceManagerPanelService.registerResourceType({
      id: SCRIPTS_TYPE_ID,
      legacyPanelKey: 'resource-manager-scripts',
      isEnabled: () => !this.resourceManagerScriptsSettingsService.disabled,
    });
  }
}
