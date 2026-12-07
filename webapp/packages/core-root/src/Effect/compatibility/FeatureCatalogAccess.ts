/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { createAtom } from 'mobx';

import { serverFeatureCatalog } from '../state/serverFeatureCatalog.js';
import { EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class FeatureCatalogAccess extends Bootstrap {
  private readonly observation = createAtom('Server feature membership');
  private unsubscribe?: () => void;
  private unsubscribeSnapshot?: () => void;

  constructor(private readonly runtime: EffectCompatibilityBootstrap) {
    super();
  }

  override load(): void {
    const application = this.runtime.application;
    this.unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        this.unsubscribeSnapshot?.();
        const session = result._tag === 'Success' && result.value.active ? result.value : undefined;
        this.unsubscribeSnapshot = session?.registry.subscribe(serverFeatureCatalog, () => this.observation.reportChanged());
        this.observation.reportChanged();
      },
      { immediate: true },
    );
  }

  has(id: string): boolean {
    this.observation.reportObserved();
    const session = this.runtime.applicationIfInitialized?.current;

    return !!session?.active && session.registry.get(serverFeatureCatalog).features.some(feature => feature.id === id);
  }

  protected override dispose(): void {
    this.unsubscribe?.();
    this.unsubscribeSnapshot?.();
  }
}
