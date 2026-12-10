/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CachedDataResource } from '@cloudbeaver/core-resource';

import { SessionResource } from './SessionResource.js';

export class SessionDataResource extends CachedDataResource<null> {
  static readonly inject = [SessionResource] as const;

  constructor(sessionResource: SessionResource) {
    super(() => null);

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
