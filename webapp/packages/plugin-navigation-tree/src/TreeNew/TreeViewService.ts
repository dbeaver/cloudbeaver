/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ACTION_COLLAPSE_ALL, AppView } from '@cloudbeaver/core-view';

export class TreeViewService extends AppView {
  constructor() {
    super();
    this.registerAction(ACTION_COLLAPSE_ALL);
  }
}
