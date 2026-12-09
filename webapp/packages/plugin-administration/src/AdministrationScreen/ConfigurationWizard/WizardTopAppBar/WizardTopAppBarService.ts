/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { Fill, importLazyComponent, PlaceholderContainer } from '@cloudbeaver/core-blocks';

const ConfigurationWizardTitle = importLazyComponent(() => import('./ConfigurationWizardTitle.js').then(m => m.ConfigurationWizardTitle));

export class WizardTopAppBarService {
  readonly placeholder = new PlaceholderContainer();

  constructor() {
    this.placeholder.add(ConfigurationWizardTitle, 1);
    this.placeholder.add(Fill, 3);
  }
}

export class WizardTopAppBar extends Context.Service<WizardTopAppBar, WizardTopAppBarService>()('@cloudbeaver/plugin-administration/WizardTopAppBar') {
  static readonly layer = Layer.sync(WizardTopAppBar, () => new WizardTopAppBarService());
}
