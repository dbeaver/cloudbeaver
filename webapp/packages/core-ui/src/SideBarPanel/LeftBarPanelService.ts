/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { TabsContainer } from '../Tabs/TabsContainer/TabsContainer.js';

export class LeftBarPanelService {
  readonly tabsContainer: TabsContainer;

  constructor() {
    this.tabsContainer = new TabsContainer('Left Side Bar');
  }
}

export class AppLeftSidebar extends Context.Service<AppLeftSidebar, LeftBarPanelService>()('@cloudbeaver/core-ui/AppLeftSidebar') {
  static readonly layer = Layer.sync(AppLeftSidebar, () => new LeftBarPanelService());
}
