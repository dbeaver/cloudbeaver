/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { Fill, PlaceholderContainer } from '@cloudbeaver/core-blocks';

export class AdministrationTopAppBarService {
  readonly navBarPlaceholder = new PlaceholderContainer();
  readonly placeholder = new PlaceholderContainer();

  constructor() {
    this.placeholder.add(Fill, 3);
  }
}

export class AdministrationTopAppBar extends Context.Service<AdministrationTopAppBar, AdministrationTopAppBarService>()(
  '@cloudbeaver/plugin-administration/AdministrationTopAppBar',
) {
  static readonly layer = Layer.sync(AdministrationTopAppBar, () => new AdministrationTopAppBarService());
}
