/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { UserInfoResource } from '../../UserInfoResource.js';

@injectable(() => [UserInfoResource])
export class ActiveUserCompatibilityBootstrap extends Bootstrap {
  private stop?: () => void;

  constructor(private readonly userInfoResource: UserInfoResource) {
    super();
  }

  override load(): void {
    this.stop = this.userInfoResource.observe();
  }

  protected override dispose(): void {
    this.stop?.();
  }
}
