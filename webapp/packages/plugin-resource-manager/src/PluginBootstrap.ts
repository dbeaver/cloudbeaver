/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { ResourceProjectsResource } from './ResourceProjectsResource.js';

@injectable(() => [ResourceProjectsResource])
export class PluginBootstrap extends Bootstrap {
  private stopObservingIdentity?: () => void;

  constructor(private readonly resourceProjectsResource: ResourceProjectsResource) {
    super();
  }

  override register(): void {
    this.stopObservingIdentity ??= this.resourceProjectsResource.observeIdentity();
  }

  protected override dispose(): void {
    this.stopObservingIdentity?.();
  }
}
