/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap } from '@cloudbeaver/core-di';

import type { SQLCodeEditorPanelService } from './SQLEditor/SQLCodeEditorPanel/SQLCodeEditorPanelService.js';

export class PluginBootstrap extends Bootstrap {
  constructor(private readonly sqlCodeEditorPanelService: SQLCodeEditorPanelService) {
    super();
  }

  override register(): void | Promise<void> {
    this.sqlCodeEditorPanelService.registerPanel();
  }
}
