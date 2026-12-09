/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { TabsContainer } from '../Tabs/TabsContainer/TabsContainer.js';

export class BottomPanelService {
  readonly tabsContainer: TabsContainer;
  isDisabled: () => boolean = () => false;

  constructor() {
    this.tabsContainer = new TabsContainer('Bottom Panel');
  }
}

export class AppBottomPanel extends Context.Service<AppBottomPanel, BottomPanelService>()('@cloudbeaver/core-ui/AppBottomPanel') {
  static readonly layer = Layer.sync(AppBottomPanel, () => new BottomPanelService());
}
