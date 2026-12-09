/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { Fill, PlaceholderContainer } from '@cloudbeaver/core-blocks';

import { AppStateMenu } from './AppStateMenu/AppStateMenu.js';
import { MainMenu } from './MainMenu/MainMenu.js';

export class TopNavService {
  readonly placeholder = new PlaceholderContainer();

  constructor() {
    this.placeholder.add(MainMenu, 1);
    this.placeholder.add(Fill, 3);
    this.placeholder.add(AppStateMenu);
  }
}

export class TopNavigation extends Context.Service<TopNavigation, TopNavService>()('@cloudbeaver/plugin-top-app-bar/TopNavigation') {
  static readonly layer = Layer.sync(TopNavigation, () => new TopNavService());
}
