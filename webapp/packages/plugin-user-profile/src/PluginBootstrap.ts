/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { TopNavService } from '@cloudbeaver/plugin-top-app-bar';

const UserMenu = importLazyComponent(() => import('./UserMenu/UserMenu.js').then(m => m.UserMenu));

export class PluginBootstrap extends Bootstrap {
  static readonly inject = [TopNavService] as const;

  constructor(private readonly topNavService: TopNavService) {
    super();
  }

  override register(): void {
    this.topNavService.placeholder.add(UserMenu, 4);
  }
}
