/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, inject } from '@cloudbeaver/core-di';
import { TopNavService } from '@cloudbeaver/plugin-top-app-bar';
import { LogoLazy } from './LogoLazy.js';

export class AppLogoPluginBootstrap extends Bootstrap {
  private readonly topNavService = inject(TopNavService);

  override register() {
    this.topNavService.placeholder.add(LogoLazy, 0);
  }
}
