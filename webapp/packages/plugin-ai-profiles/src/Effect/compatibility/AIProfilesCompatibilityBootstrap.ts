/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { AIProfilesResource } from '../../AIProfilesResource.js';

@injectable(() => [AIProfilesResource])
export class AIProfilesCompatibilityBootstrap extends Bootstrap {
  private release?: () => void;

  constructor(private readonly aiProfilesResource: AIProfilesResource) {
    super();
  }

  override register(): void {
    this.release = this.aiProfilesResource.observe();
  }

  protected override dispose(): void {
    this.release?.();
  }
}
