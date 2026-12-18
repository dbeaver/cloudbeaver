/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ResourceFoldersService } from './NavNodes/ResourceFoldersService.js';
import { NavTreeRMContextMenuService } from './NavTreeRMContextMenuService.js';

@injectable(() => [ResourceFoldersService, NavTreeRMContextMenuService])
export class NavigationTreeRMBootstrap extends Bootstrap {
  constructor(
    private readonly resourceFoldersService: ResourceFoldersService,
    private readonly navTreeRMContextMenuService: NavTreeRMContextMenuService,
  ) {
    super();
  }

  override register(): void {
    this.resourceFoldersService.register();
    this.navTreeRMContextMenuService.register();
  }
}
