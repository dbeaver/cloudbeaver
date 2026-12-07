/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Effect } from 'effect';
import { AtomRegistry } from 'effect/reactivity';

import { serverLicenseState } from '../state/serverLicenseState.js';
import { type EffectApplicationOwner, EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';
import { ServerLicenseProjectionSuperseded } from './errors/ServerLicenseProjectionSuperseded.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class ServerLicenseBootstrap extends Bootstrap {
  private application?: EffectApplicationOwner['application'];

  constructor(private readonly runtime: EffectCompatibilityBootstrap) {
    super();
  }

  override register(): void {
    this.application = this.runtime.application;
  }

  get snapshot() {
    const application = this.application;
    const target = application?.current;
    const state = target?.active && !application?.isDisposed ? target.registry.get(serverLicenseState) : null;

    return target && state ? target.registry.get(state.snapshot) : null;
  }

  capture(refresh = false) {
    const application = this.application;
    const target = application?.current;
    const state = target?.active ? target.registry.get(serverLicenseState) : null;
    const epoch = target && state ? target.registry.get(state.snapshot).epoch : null;
    const isCurrent = () =>
      application !== undefined &&
      target !== undefined &&
      state !== null &&
      target.active &&
      !application.isDisposed &&
      application.current === target &&
      target.registry.get(state.snapshot).epoch === epoch;

    const superseded = (cause?: unknown) => new ServerLicenseProjectionSuperseded({ incarnation: target?.incarnation ?? null, cause });
    let acceptedRevision: number | undefined;
    const isAccepted = () =>
      target !== undefined && state !== null && isCurrent() && target.registry.get(state.snapshot).revision === acceptedRevision;

    return {
      isCurrent,
      isAccepted,
      superseded,
      invalidate: () => {
        if (!target || !state || !isCurrent()) {
          return false;
        }

        Effect.runSync(Effect.provideService(state.invalidate, AtomRegistry.AtomRegistry, target.registry));
        return true;
      },
      run: async (signal?: AbortSignal) => {
        if (!target || !state || !isCurrent()) {
          throw superseded();
        }

        try {
          const receipt = await Effect.runPromise(target.run(refresh ? state.refreshSnapshot : state.readSnapshot), { signal });
          acceptedRevision = receipt.revision;

          if (!isAccepted()) {
            throw superseded();
          }

          return receipt.value;
        } catch (cause) {
          if (!isCurrent()) {
            throw superseded(cause);
          }

          throw cause;
        }
      },
    };
  }

  invalidate(): void {
    this.update(false);
  }

  clear(): void {
    this.update(true);
  }

  private update(clear: boolean): void {
    const application = this.application;
    const target = application?.current;
    const state = target?.active && !application?.isDisposed ? target.registry.get(serverLicenseState) : null;

    if (target && state) {
      Effect.runSync(Effect.provideService(clear ? state.clear : state.invalidate, AtomRegistry.AtomRegistry, target.registry));
    }
  }

  protected override dispose(): void {
    this.application = undefined;
  }
}
