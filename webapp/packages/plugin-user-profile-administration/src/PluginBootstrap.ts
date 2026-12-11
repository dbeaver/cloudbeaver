/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, inject } from '@cloudbeaver/core-di';
import { AdministrationTopAppBarService } from '@cloudbeaver/plugin-administration';
import { UserMenu } from '@cloudbeaver/plugin-user-profile';

export class PluginBootstrap extends Bootstrap {
  private readonly administrationTopAppBarService = inject(AdministrationTopAppBarService);

  override register(): void {
    this.administrationTopAppBarService.placeholder.add(UserMenu, 4);
  }
}
