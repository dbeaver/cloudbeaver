/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { TabsContainer } from '../Tabs/TabsContainer/TabsContainer.js';

export class SideBarPanelService {
  readonly tabsContainer: TabsContainer;

  constructor() {
    this.tabsContainer = new TabsContainer('Right Side Bar');
  }
}

export class AppRightSidebar extends Context.Service<AppRightSidebar, SideBarPanelService>()('@cloudbeaver/core-ui/AppRightSidebar') {
  static readonly layer = Layer.sync(AppRightSidebar, () => new SideBarPanelService());
}
