/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { ResourceManagerPanelService } from './ResourceManagerPanel/ResourceManagerPanelService.js';
import { ResourceFoldersBootstrap } from './NavNodes/ResourceFoldersBootstrap.js';
import { NavTreeRMContextMenuBootstrap } from './NavTreeRMContextMenuBootstrap.js';

@injectable(() => [ResourceManagerPanelService, ResourceFoldersBootstrap, NavTreeRMContextMenuBootstrap])
export class NavigationTreeRMBootstrap extends Bootstrap {
  constructor(
    private readonly resourceManagerPanelService: ResourceManagerPanelService,
    private readonly resourceFoldersBootstrap: ResourceFoldersBootstrap,
    private readonly navTreeRMContextMenuBootstrap: NavTreeRMContextMenuBootstrap,
  ) {
    super();
  }

  override register(): void {
    this.resourceManagerPanelService.register();
    this.resourceFoldersBootstrap.register();
    this.navTreeRMContextMenuBootstrap.register();
  }
}
