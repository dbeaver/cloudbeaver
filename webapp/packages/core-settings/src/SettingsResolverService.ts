/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { SettingsResolverSource } from './SettingsResolverSource.js';

export class SettingsResolverService extends SettingsResolverSource {
  constructor() {
    super();
  }
}

export class CoreSettingsResolver extends Context.Service<CoreSettingsResolver, SettingsResolverService>()('@cloudbeaver/core-settings/CoreSettingsResolver') {
  static readonly layer = Layer.sync(CoreSettingsResolver, () => new SettingsResolverService());
}
