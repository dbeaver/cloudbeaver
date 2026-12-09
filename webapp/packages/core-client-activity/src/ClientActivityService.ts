/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Scope } from 'effect';
import { action, makeObservable, observable } from 'mobx';

import type { AppEffectRuntime } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';

import type { ClientActivity } from './ClientActivity.js';

export { INACTIVE_PERIOD_TIME } from './ClientActivity.js';

export class ClientActivityService {
  public isActive: boolean;
  public onActiveStateChange: IExecutor<boolean>;
  private disposed = false;

  constructor(
    private readonly runtime: AppEffectRuntime,
    private readonly activity: ClientActivity['Service'],
    scope = runtime.scope,
  ) {
    this.isActive = runtime.runSync(this.activity.isActive);
    this.onActiveStateChange = new Executor();

    makeObservable(this, {
      isActive: observable,
      resetActivity: action.bound,
      updateActivity: action.bound,
    });

    const publish = action((active: boolean) => {
      this.isActive = active;
      void this.onActiveStateChange.execute(active);
    });

    const subscription = this.activity.subscribe(active => Effect.sync(() => publish(active)));

    runtime.runSync(Scope.provide(scope)(subscription));
  }

  resetActivity(): void {
    if (!this.disposed) {
      this.runtime.runSync(this.activity.resetActivity());
    }
  }

  updateActivity(): void {
    if (!this.disposed) {
      this.runtime.runSync(this.activity.updateActivity());
    }
  }

  [Symbol.dispose](): void {
    this.disposed = true;
  }
}
