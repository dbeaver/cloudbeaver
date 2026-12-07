/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';

import { ResourceManagerResource } from '../../ResourceManagerResource.js';
import { resourceManagerBindings } from '../session/resourceManagerBindings.js';

@injectable(() => [EffectCompatibilityBootstrap, ResourceManagerResource])
export class ResourceManagerCompatibilityBootstrap extends Bootstrap {
  private unsubscribe: (() => void) | undefined;
  private disposed = false;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly resourceManagerResource: ResourceManagerResource,
  ) {
    super();
  }

  override load(): void {
    if (this.disposed || this.unsubscribe) {
      return;
    }

    const application = this.runtime.application;
    const accept = () => {
      if (this.disposed || !this.unsubscribe || application.isDisposed) {
        return;
      }

      const result = application.registry.get(application.session);
      const target = result._tag === 'Success' ? result.value : null;
      const binding = target?.active ? target.registry.get(resourceManagerBindings) : null;
      const current = () =>
        this.unsubscribe === unsubscribe &&
        !application.isDisposed &&
        application.registry.get(application.session) === result &&
        (target === null || (target.active && application.current === target && target.registry.get(resourceManagerBindings) === binding));

      this.resourceManagerResource.acceptSessionChange(binding?.inventory ?? null, current);
    };

    const unsubscribe = application.registry.subscribe(application.session, accept);
    this.unsubscribe = unsubscribe;

    try {
      accept();
    } catch (error) {
      this.unsubscribe = undefined;
      unsubscribe();
      throw error;
    }
  }

  protected override dispose(): void {
    this.disposed = true;
    const unsubscribe = this.unsubscribe;
    this.unsubscribe = undefined;

    if (unsubscribe) {
      unsubscribe();
      this.resourceManagerResource.acceptSessionChange(null, () => true);
    }
  }
}
