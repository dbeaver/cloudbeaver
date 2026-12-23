/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { CachedDataResource } from '@cloudbeaver/core-resource';

import { SessionResource } from './SessionResource.js';

export class SessionDataResource extends CachedDataResource<null> {
  constructor() {
    super(() => null);
    const sessionResource = inject(SessionResource);

    this.sync(
      sessionResource,
      () => {},
      () => {},
    );
  }

  protected async loader(): Promise<null> {
    return null;
  }
}
