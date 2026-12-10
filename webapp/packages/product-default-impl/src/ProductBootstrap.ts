/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap } from '@cloudbeaver/core-di';
import { VersionUpdateService } from '@cloudbeaver/core-version-update';

const UpdateInstruction = importLazyComponent(() => import('./UpdateInstruction.js').then(m => m.UpdateInstruction));

export class ProductBootstrap extends Bootstrap {
  static readonly inject = [VersionUpdateService] as const;

  constructor(private readonly versionUpdateService: VersionUpdateService) {
    super();
  }

  override register() {
    this.versionUpdateService.registerVersionInstruction(() => UpdateInstruction);
  }
}
