/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, inject } from '@cloudbeaver/core-di';

import { UserConfigurationService } from './UserConfiguration/UserConfigurationService.js';
import { UserInfoResource } from './UserInfoResource.js';

export class UserConfigurationBootstrap extends Bootstrap {
  private readonly userInfoResource = inject(UserInfoResource);
  private readonly userConfigurationService = inject(UserConfigurationService);

  override register(): void {
    this.userConfigurationService.register();
  }

  override async load(): Promise<void> {
    await this.userInfoResource.load();
  }
}
