/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Layer } from 'effect';

import { SettingsResolverSource } from './SettingsResolverSource.js';

export class UserSettingsResolverService extends SettingsResolverSource {
  constructor() {
    super();
  }
}

export class UserSettingsResolver extends Context.Service<UserSettingsResolver, UserSettingsResolverService>()('@cloudbeaver/core-settings/UserSettingsResolver') {
  static readonly layer = Layer.sync(UserSettingsResolver, () => new UserSettingsResolverService());
}
