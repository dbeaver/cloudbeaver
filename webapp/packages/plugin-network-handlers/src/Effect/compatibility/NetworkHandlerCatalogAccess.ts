/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { NetworkHandlerDescriptor } from '@cloudbeaver/core-sdk';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { observable, runInAction } from 'mobx';

import {
  captureNetworkHandlerCatalog,
  emptyNetworkHandlerCatalog,
  networkHandlerCatalogSnapshot,
  type INetworkHandlerCatalogRead,
} from '../state/networkHandlerCatalogState.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class NetworkHandlerCatalogAccess extends Bootstrap {
  private readonly change = observable.box(0);
  private unsubscribeSession?: () => void;
  private unsubscribeSnapshot?: () => void;

  constructor(private readonly effects: EffectCompatibilityBootstrap) {
    super();
  }

  override load(): void {
    const application = this.effects.application;
    const changed = () => runInAction(() => this.change.set(this.change.get() + 1));

    this.unsubscribeSession = application.registry.subscribe(
      application.session,
      result => {
        this.unsubscribeSnapshot?.();
        this.unsubscribeSnapshot = result._tag === 'Success' ? result.value.registry.subscribe(networkHandlerCatalogSnapshot, changed) : undefined;
        changed();
      },
      { immediate: true },
    );
  }

  capture(): INetworkHandlerCatalogRead {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      throw new Error('The network handler catalog session is unavailable');
    }

    return captureNetworkHandlerCatalog(session);
  }

  get values(): readonly NetworkHandlerDescriptor[] {
    return this.snapshot.rows;
  }

  get loader(): ILoadableState & { isOutdated(): boolean } {
    const snapshot = () => this.snapshot;
    return {
      get exception() {
        return snapshot().exception;
      },
      isError: () => snapshot().exception !== null,
      isLoaded: () => snapshot().loaded,
      isLoading: () => snapshot().loading,
      isOutdated: () => !snapshot().fresh,
      load: async () => {
        await this.capture().load();
      },
      reload: async () => {
        await this.capture().load(true);
      },
    };
  }

  protected override dispose(): void {
    this.unsubscribeSnapshot?.();
    this.unsubscribeSession?.();
  }

  private get snapshot() {
    this.change.get();
    const session = this.effects.applicationIfInitialized?.current;

    return session?.active ? session.registry.get(networkHandlerCatalogSnapshot) : emptyNetworkHandlerCatalog;
  }
}
