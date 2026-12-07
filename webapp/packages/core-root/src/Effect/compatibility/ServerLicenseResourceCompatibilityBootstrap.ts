/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import type { Atom } from 'effect/reactivity';

import { ServerLicenseStatusResource } from '../../ServerLicenseStatusResource.js';
import { serverLicenseState } from '../state/serverLicenseState.js';
import { EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';

@injectable(() => [EffectCompatibilityBootstrap, ServerLicenseStatusResource])
export class ServerLicenseResourceCompatibilityBootstrap extends Bootstrap {
  private unsubscribe?: () => void;
  private unsubscribeSnapshot?: () => void;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly serverLicenseStatusResource: ServerLicenseStatusResource,
  ) {
    super();
  }

  override load(): void {
    const application = this.runtime.application;
    let previousTarget: typeof application.current;
    this.unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        this.unsubscribeSnapshot?.();
        this.unsubscribeSnapshot = undefined;
        const target = result._tag === 'Success' && result.value.active ? result.value : undefined;

        if (previousTarget && previousTarget !== target) {
          this.serverLicenseStatusResource.acceptSessionChange();
        }

        previousTarget = target;

        if (!target || application.current !== target) {
          return;
        }

        const state = target.registry.get(serverLicenseState);

        if (!state) {
          return;
        }

        let accepted: Atom.Type<typeof state.snapshot> | undefined;
        this.unsubscribeSnapshot = target.registry.subscribe(
          state.snapshot,
          snapshot => {
            if (target.active && !application.isDisposed && application.current === target) {
              const previous = accepted;
              accepted = snapshot;
              this.serverLicenseStatusResource.acceptSnapshot(snapshot, previous);
            }
          },
          { immediate: true },
        );
      },
      { immediate: true },
    );
  }

  protected override dispose(): void {
    this.unsubscribe?.();
    this.unsubscribeSnapshot?.();
    this.serverLicenseStatusResource.acceptSessionChange();
  }
}
