/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import type { ProductSession } from '@cloudbeaver/core-root/module';
import type { SessionExpireService } from '@cloudbeaver/core-root';
import { AdministrationTopAppBarService } from '@cloudbeaver/plugin-administration';

import { importLazyComponent } from '@cloudbeaver/core-blocks';

const AdminTopNavBar = importLazyComponent(() => import('./TopNavBar/AdminTopNavBar.js').then(m => m.AdminTopNavBar));

@injectable(() => [AdministrationTopAppBarService])
export class PluginBootstrap extends Bootstrap {
  constructor(private readonly administrationTopAppBarService: AdministrationTopAppBarService) {
    super();
  }

  override register(): void | Promise<void> {
    this.administrationTopAppBarService.navBarPlaceholder.add(AdminTopNavBar);
  }

  registerWithHeader(application: ProductSession['Service']['application'], expiry: Pick<SessionExpireService, 'expired'>): void {
    const { navBarPlaceholder, placeholder } = this.administrationTopAppBarService;
    const BoundAdminTopNavBar = importLazyComponent(() =>
      import('./TopNavBar/AdminTopNavBar.js').then(m => m.bindAdminTopNavBar(application, placeholder, expiry)),
    );

    navBarPlaceholder.add(BoundAdminTopNavBar);
  }
}
