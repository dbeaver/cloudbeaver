/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { AtomRegistry } from 'effect/reactivity';

import { serverSettingsCatalogState } from '../state/settingsCatalogBinding.js';
import { EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';
import { SettingsCatalogProjectionSuperseded } from './errors/SettingsCatalogProjectionSuperseded.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class ServerSettingsCatalogBootstrap extends Bootstrap {
  readonly loader: ILoadableState = new SettingsCatalogLoader(this);

  constructor(private readonly runtime: EffectCompatibilityBootstrap) {
    super();
  }

  get snapshot() {
    const binding = this.current();
    return binding ? binding.target.registry.get(binding.state.snapshot) : null;
  }

  get presentation() {
    const binding = this.current();
    return binding ? binding.target.registry.get(binding.state.presentation) : null;
  }

  capture(refresh = false) {
    const binding = this.current();
    const epoch = binding?.target.registry.get(binding.state.snapshot).epoch;
    const incarnation = binding?.target.incarnation ?? null;
    const isCurrent = () =>
      binding !== null &&
      binding.target.active &&
      !binding.application.isDisposed &&
      binding.application.current === binding.target &&
      binding.target.registry.get(serverSettingsCatalogState) === binding.state &&
      binding.target.registry.get(binding.state.snapshot).epoch === epoch;

    const superseded = (cause?: unknown) => new SettingsCatalogProjectionSuperseded({ incarnation, cause });

    return {
      isCurrent,
      superseded,
      run: async (signal?: AbortSignal): Promise<void> => {
        if (!binding || !isCurrent()) {
          throw superseded();
        }

        try {
          await Effect.runPromise(binding.target.run(binding.state.read(refresh, epoch)), { signal });

          if (!isCurrent()) {
            throw superseded();
          }

          const presentation = binding.target.registry.get(binding.state.presentation);

          if (presentation._tag === 'Failure') {
            throw Cause.squash(presentation.cause);
          }

          if (presentation._tag !== 'Success') {
            throw new Error('Settings descriptor projection is not initialized');
          }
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
    const binding = this.current();

    if (binding) {
      Effect.runSync(Effect.provideService(binding.state.invalidate, AtomRegistry.AtomRegistry, binding.target.registry));
    }
  }

  clear(): void {
    const binding = this.current();

    if (binding) {
      Effect.runSync(Effect.provideService(binding.state.clear, AtomRegistry.AtomRegistry, binding.target.registry));
    }
  }

  private current() {
    const application = this.runtime.application;
    const target = application.current;
    const state = target?.active && !application.isDisposed ? target.registry.get(serverSettingsCatalogState) : null;

    return target && state ? { application, target, state } : null;
  }
}

class SettingsCatalogLoader implements ILoadableState {
  constructor(private readonly catalog: ServerSettingsCatalogBootstrap) {}

  get exception(): Error | null {
    const snapshot = this.catalog.snapshot;
    const view = this.catalog.presentation;
    let cause = null;

    if (view?._tag === 'Failure') {
      cause = view.cause;
    } else if (snapshot?.result._tag === 'Failure') {
      cause = snapshot.result.cause;
    }

    if (!cause) {
      return null;
    }

    const error = Cause.squash(cause);

    return error instanceof Error ? error : new Error(String(error), { cause: error });
  }

  isLoaded(): boolean {
    return this.catalog.snapshot !== null && this.catalog.snapshot.value !== null;
  }
  isLoading(): boolean {
    return this.catalog.snapshot?.result.waiting === true;
  }
  isOutdated(): boolean {
    return this.catalog.snapshot?.needsRefresh ?? true;
  }
  isError(): boolean {
    return this.catalog.presentation?._tag === 'Failure' || this.catalog.snapshot?.result._tag === 'Failure';
  }
  load(): Promise<void> {
    return this.catalog.capture().run();
  }
  reload(): Promise<void> {
    return this.catalog.capture(true).run();
  }
}
