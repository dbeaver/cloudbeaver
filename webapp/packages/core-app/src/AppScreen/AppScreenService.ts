/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { PlaceholderContainer } from '@cloudbeaver/core-blocks';

export const PANEL_ID_LEFT_SIDEBAR = 'dbeaver-left-sidebar';
export const PANEL_ID_RIGHT_SIDEBAR = 'dbeaver-right-sidebar';
export const PANEL_ID_MAIN_CONTENT = 'dbeaver-main-content';
export const PANEL_ID_BOTTOM_PANEL = 'tools-panel';

export class AppScreenService {
  static screenName = 'app';
  readonly placeholder: PlaceholderContainer;
  readonly rightAreaTop: PlaceholderContainer;

  constructor() {
    this.placeholder = new PlaceholderContainer();
    this.rightAreaTop = new PlaceholderContainer();
  }
}

export class AppScreenAreas extends Context.Service<AppScreenAreas, AppScreenService>()('@cloudbeaver/core-app/AppScreenAreas') {
  static readonly layer = Layer.sync(AppScreenAreas, () => new AppScreenService());
}
