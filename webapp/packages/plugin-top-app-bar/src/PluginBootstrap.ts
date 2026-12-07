/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AppScreenService } from '@cloudbeaver/core-app';
import { createPlaceholderWithExpiry } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable, type IServiceProvider } from '@cloudbeaver/core-di';
import type { SessionExpireService } from '@cloudbeaver/core-root';

import { bindPublicTopNavBar, PublicTopNavBar } from './TopNavBar/PublicTopNavBar.js';
import type { TopNavService } from './TopNavBar/TopNavService.js';

@injectable(() => [AppScreenService])
export class PluginBootstrap extends Bootstrap {
  constructor(private readonly appScreenService: AppScreenService) {
    super();
  }

  override register(): void | Promise<void> {
    this.appScreenService.placeholder.add(PublicTopNavBar);
  }

  registerWithTopNavBar(provider: IServiceProvider, container: TopNavService['placeholder'], expiry: Pick<SessionExpireService, 'expired'>): void {
    this.appScreenService.placeholder.add(bindPublicTopNavBar(provider, container, PublicTopNavBar, createPlaceholderWithExpiry(expiry)));
  }
}
