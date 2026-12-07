/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Effect } from 'effect';
import { createAtom } from 'mobx';

import type { EffectSession } from '../lifecycle/EffectSession.js';
import type { NavigatorDefaultsValue } from '../state/NavigatorDefaultsWriteAttempt.js';
import { navigatorDefaultsState } from '../state/navigatorDefaultsBinding.js';
import { EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';
import { NavigatorDefaultsProjectionSuperseded } from './errors/NavigatorDefaultsProjectionSuperseded.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class NavigatorDefaultsBootstrap extends Bootstrap {
  private readonly observation = createAtom('NavigatorDefaults');
  private activationFailure: { readonly session: EffectSession; readonly cause: unknown } | undefined;

  constructor(private readonly runtime: EffectCompatibilityBootstrap) {
    super();
  }

  private get snapshot() {
    this.observation.reportObserved();
    const binding = this.binding();

    return binding ? binding.target.registry.get(binding.state.snapshot) : null;
  }

  isLoaded(): boolean {
    const snapshot = this.snapshot;

    return snapshot?.value != null || snapshot?.result._tag === 'Success';
  }

  isOutdated(): boolean {
    return this.snapshot?.needsRefresh ?? true;
  }

  capture(
    target: EffectSession,
    admitted: () => boolean,
  ): {
    isLoaded: () => boolean;
    isOutdated: () => boolean;
    accepts: (value: NavigatorDefaultsValue) => boolean;
    read: (signal?: AbortSignal) => Promise<NavigatorDefaultsValue>;
  } {
    const binding = this.binding(target);
    const isCurrent = () => !!binding && admitted() && target.active && target.registry.get(navigatorDefaultsState) === binding.state;
    const snapshot = () => {
      this.observation.reportObserved();

      return binding && isCurrent() ? target.registry.get(binding.state.snapshot) : null;
    };

    return {
      isLoaded: () => {
        const current = snapshot();
        return current?.value != null || current?.result._tag === 'Success';
      },
      isOutdated: () => snapshot()?.needsRefresh ?? true,
      accepts: value => {
        const current = snapshot();
        return current?.result._tag === 'Success' && !current.needsRefresh && !current.result.waiting && current.result.value === value;
      },
      read: signal => this.readFor(target, isCurrent, signal),
    };
  }

  notifySnapshotChanged(): void {
    this.observation.reportChanged();
  }

  resetObservation(): void {
    this.activationFailure = undefined;
    this.notifySnapshotChanged();
  }

  failActivation(session: EffectSession, cause: unknown): void {
    this.activationFailure = { session, cause };
    this.notifySnapshotChanged();
  }

  async readDefaults(): Promise<NavigatorDefaultsValue> {
    const result = await this.readFor(this.runtime.applicationIfInitialized?.current, () => true);
    return { ...result };
  }

  private async readFor(target: EffectSession | undefined, admitted: () => boolean, signal?: AbortSignal): Promise<NavigatorDefaultsValue> {
    signal?.throwIfAborted();
    const binding = target && admitted() ? this.binding(target) : null;

    if (!binding) {
      throw new NavigatorDefaultsProjectionSuperseded({ incarnation: target?.incarnation ?? null });
    }

    const previous = binding.target.registry.get(binding.state.snapshot);
    const epoch = previous.epoch;
    const refresh = previous.result._tag === 'Failure' && !previous.result.waiting;
    const isCurrent = () =>
      !signal?.aborted &&
      admitted() &&
      binding.target.active &&
      !binding.application.isDisposed &&
      binding.application.current === binding.target &&
      binding.target.registry.get(navigatorDefaultsState) === binding.state &&
      binding.target.registry.get(binding.state.snapshot).epoch === epoch;

    const superseded = (cause?: unknown) => new NavigatorDefaultsProjectionSuperseded({ incarnation: binding.target.incarnation, cause });
    const failure = this.activationFailure;

    if (failure?.session === binding.target) {
      throw new LoadingError(
        () => {
          if (isCurrent() && this.activationFailure === failure) {
            this.runtime.requestReset();
          }
        },
        undefined,
        { cause: failure.cause },
      );
    }

    try {
      const read = Effect.gen(function* readNavigatorDefaults() {
        if (!isCurrent()) {
          return yield* Effect.fail(superseded());
        }

        return yield* binding.state.read(refresh, epoch, isCurrent);
      });

      const result = await Effect.runPromise(binding.target.run(read), { signal });

      if (!isCurrent()) {
        throw superseded();
      }

      return result;
    } catch (cause) {
      throw isCurrent() ? cause : superseded(cause);
    }
  }

  private binding(expected?: EffectSession) {
    const application = this.runtime.applicationIfInitialized;

    if (!application) {
      return null;
    }

    const target = expected ?? application.current;

    if (application.current !== target) {
      return null;
    }

    const state = target?.active && !application.isDisposed ? target.registry.get(navigatorDefaultsState) : null;

    return target && state ? { application, target, state } : null;
  }
}
