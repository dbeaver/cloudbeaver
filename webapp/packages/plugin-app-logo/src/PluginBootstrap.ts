/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { TopNavService } from '@cloudbeaver/plugin-top-app-bar';
import { LogoLazy } from './LogoLazy.js';

@injectable(() => [TopNavService])
export class AppLogoPluginBootstrap extends Bootstrap {
  constructor(private readonly topNavService: TopNavService) {
    super();
  }

  override register(): void {
    this.registerWithLogo(LogoLazy);
  }

  registerWithLogo(logo: typeof LogoLazy): void {
    this.topNavService.placeholder.add(logo, 0);
  }
}
