/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { createAtom } from 'mobx';

import type { EffectSession } from '../lifecycle/EffectSession.js';
import {
  invalidateProductMetadata,
  type ProductInfo,
  productMetadataSnapshot,
  ProductMetadataSuperseded,
  readProductMetadata,
} from '../state/productMetadataState.js';
import { EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';

@injectable(() => [EffectCompatibilityBootstrap, LocalizationService])
export class ProductMetadataAccess extends Bootstrap {
  private readonly observation = createAtom('Product metadata');
  private unsubscribe?: () => void;
  private unsubscribeSnapshot?: () => void;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly localization: LocalizationService,
  ) {
    super();
  }

  override load(): void {
    const application = this.runtime.application;
    this.unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        this.unsubscribeSnapshot?.();
        const session = result._tag === 'Success' && result.value.active ? result.value : undefined;
        this.unsubscribeSnapshot = session?.registry.subscribe(productMetadataSnapshot, () => this.observation.reportChanged());
        this.observation.reportChanged();
      },
      { immediate: true },
    );
  }

  get data(): ProductInfo | null {
    return this.snapshot(this.runtime.applicationIfInitialized?.current)?.data ?? null;
  }

  invalidate(): void {
    const session = this.runtime.applicationIfInitialized?.current;

    if (session?.active) {
      invalidateProductMetadata(session);
    }
  }

  capture(
    session = this.runtime.applicationIfInitialized?.current,
    admitted?: () => boolean,
  ): {
    isLoaded: () => boolean;
    isOutdated: () => boolean;
    accepts: (data: ProductInfo) => boolean;
    read: (signal?: AbortSignal) => Promise<ProductInfo>;
  } {
    return {
      isLoaded: () => this.snapshot(session)?.data != null,
      isOutdated: () => {
        const snapshot = this.snapshot(session);
        return !snapshot || snapshot.outdated || snapshot.result._tag !== 'Success' || snapshot.result.waiting;
      },
      accepts: data => {
        const snapshot = this.snapshot(session);
        return snapshot?.result._tag === 'Success' && !snapshot.outdated && !snapshot.result.waiting && snapshot.result.value === data;
      },
      read: signal => this.read(session, true, signal ? () => !signal.aborted && (admitted?.() ?? true) : admitted),
    };
  }

  read(session: EffectSession | undefined, retry = false, admitted?: () => boolean): Promise<ProductInfo> {
    return session?.active && this.runtime.applicationIfInitialized?.current === session
      ? readProductMetadata(session, this.localization.currentLanguage, retry, admitted)
      : Promise.reject(new ProductMetadataSuperseded());
  }

  private snapshot(session: EffectSession | undefined) {
    this.observation.reportObserved();
    return session?.active && this.runtime.applicationIfInitialized?.current === session ? session.registry.get(productMetadataSnapshot) : null;
  }

  protected override dispose(): void {
    this.unsubscribe?.();
    this.unsubscribeSnapshot?.();
  }
}
