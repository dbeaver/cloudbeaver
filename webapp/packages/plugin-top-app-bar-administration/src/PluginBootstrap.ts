/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap } from '@cloudbeaver/core-di';
import { AdministrationTopAppBarService } from '@cloudbeaver/plugin-administration';

import { importLazyComponent } from '@cloudbeaver/core-blocks';

const AdminTopNavBar = importLazyComponent(() => import('./TopNavBar/AdminTopNavBar.js').then(m => m.AdminTopNavBar));

export class PluginBootstrap extends Bootstrap {
  static readonly inject = [AdministrationTopAppBarService] as const;

  constructor(private readonly administrationTopAppBarService: AdministrationTopAppBarService) {
    super();
  }

  override register(): void | Promise<void> {
    this.administrationTopAppBarService.navBarPlaceholder.add(AdminTopNavBar);
  }
}
