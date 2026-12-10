/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap } from '@cloudbeaver/core-di';
import { ProjectsNavNodeService } from '@cloudbeaver/core-navigation-tree';

import { NAV_NODE_TYPE_RM_PROJECT } from './NAV_NODE_TYPE_RM_PROJECT.js';

const RM_PROJECT_PREFIX = 'rm';

export class PluginBootstrap extends Bootstrap {
  static readonly inject = [ProjectsNavNodeService] as const;

  constructor(private readonly projectsNavNodeService: ProjectsNavNodeService) {
    super();
  }

  override register(): void | Promise<void> {
    this.addRmProjectIds();
  }

  private addRmProjectIds() {
    this.projectsNavNodeService.addProjectType(NAV_NODE_TYPE_RM_PROJECT);
    this.projectsNavNodeService.addProjectPrefix(RM_PROJECT_PREFIX + '/');
  }
}
