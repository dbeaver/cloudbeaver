/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { AppScreenService } from '@cloudbeaver/core-app';
import { Bootstrap, inject } from '@cloudbeaver/core-di';

const PublicTopNavBar = importLazyComponent(() => import('./TopNavBar/PublicTopNavBar.js').then(m => m.PublicTopNavBar));

export class PluginBootstrap extends Bootstrap {
  private readonly appScreenService = inject(AppScreenService);

  override register(): void | Promise<void> {
    this.appScreenService.placeholder.add(PublicTopNavBar);
  }
}
