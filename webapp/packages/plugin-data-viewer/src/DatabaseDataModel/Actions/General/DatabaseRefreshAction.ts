/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { ResultDataFormat } from '@cloudbeaver/core-sdk';
import { Effect, Exit } from 'effect';

import { DatabaseDataAction } from '../../DatabaseDataAction.js';
import { IDatabaseDataResult } from '../../IDatabaseDataResult.js';
import { IDatabaseDataSource } from '../../IDatabaseDataSource.js';
import { injectable } from '@cloudbeaver/core-di';

export interface IDatabaseRefreshState {
  interval: number;
  paused: boolean;
  stopOnError: boolean;
}

@injectable(() => [IDatabaseDataSource, IDatabaseDataResult, EffectCompatibilityBootstrap])
export class DatabaseRefreshAction<TResult extends IDatabaseDataResult> extends DatabaseDataAction<any, TResult> {
  static dataFormat: ResultDataFormat[] | null = null;

  get isAutoRefresh(): boolean {
    return this.state.interval > 0;
  }

  get interval(): number {
    return this.state.interval;
  }

  get paused(): boolean {
    return this.state.paused;
  }

  get stopOnError(): boolean {
    return this.state.stopOnError;
  }

  private state: Readonly<IDatabaseRefreshState> = Object.freeze({ interval: 0, paused: false, stopOnError: true });
  private readonly listeners = new Set<() => void>();
  private cancelDelay: (() => void) | null = null;
  private session: EffectSession | undefined;
  private sessionCurrent: () => boolean = () => true;
  private scheduleGeneration = 0;
  private disposed = false;

  constructor(
    source: IDatabaseDataSource<any, TResult>,
    result: TResult,
    private readonly effects?: EffectCompatibilityBootstrap,
  ) {
    super(source, result);
  }

  readonly getSnapshot = (): Readonly<IDatabaseRefreshState> => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    if (this.disposed) {
      return () => {};
    }

    const subscription = () => listener();
    this.listeners.add(subscription);

    return () => this.listeners.delete(subscription);
  };

  readonly intervalObservation = { getSnapshot: (): number => this.interval, subscribe: this.subscribe };

  setInterval(interval: number): void {
    if (this.disposed) {
      return;
    }

    this.retireSchedule();
    const previous = this.state;
    this.updateState({ ...previous, interval, paused: interval ? false : previous.paused });

    if (interval) {
      const application = this.effects?.applicationIfInitialized;
      const session = application?.current;
      this.session = session;
      this.sessionCurrent = () => !application || (session?.active === true && application.current === session);
      this.scheduleRefresh(this.scheduleGeneration);
    }

    this.notifyStateChange(previous);
  }

  setStopOnError(stopOnError: boolean): void {
    this.changeState({ ...this.state, stopOnError });
  }

  pause(): void {
    this.changeState({ ...this.state, paused: true });
  }

  resume(): void {
    this.changeState({ ...this.state, paused: false });
  }

  override dispose(): void {
    if (this.disposed) {
      return;
    }

    this.disposed = true;
    this.retireSchedule();
    this.listeners.clear();
    super.dispose();
  }

  private changeState(next: IDatabaseRefreshState): void {
    if (!this.disposed) {
      const previous = this.state;
      this.updateState(next);
      this.notifyStateChange(previous);
    }
  }

  private updateState(next: IDatabaseRefreshState): void {
    const { interval, paused, stopOnError } = this.state;

    if (!Object.is(interval, next.interval) || paused !== next.paused || stopOnError !== next.stopOnError) {
      this.state = Object.freeze(next);
    }
  }

  private notifyStateChange(previous: Readonly<IDatabaseRefreshState>): void {
    if (this.state === previous) {
      return;
    }

    for (const listener of [...this.listeners]) {
      if (this.listeners.has(listener)) {
        try {
          listener();
        } catch (error) {
          console.error(error);
        }
      }
    }
  }

  private retireSchedule(): void {
    this.scheduleGeneration++;
    this.cancelDelay?.();
    this.cancelDelay = null;
    this.session = undefined;
    this.sessionCurrent = () => true;
  }

  private scheduleRefresh(generation: number): void {
    if (this.state.interval <= 0 || !this.isCurrentSchedule(generation)) {
      return;
    }

    const interval = this.state.interval;
    const session = this.session;

    if (session) {
      const controller = new AbortController();
      this.cancelDelay = () => controller.abort();
      void Effect.runPromiseExit(session.run(Effect.sleep(interval)), { signal: controller.signal }).then(exit => {
        if (Exit.isSuccess(exit)) {
          void this.refresh(generation);
        }
      });
    } else {
      const timer = setTimeout(() => void this.refresh(generation), interval);
      this.cancelDelay = () => clearTimeout(timer);
    }
  }

  private isCurrentSchedule(generation: number): boolean {
    return !this.disposed && generation === this.scheduleGeneration && this.sessionCurrent();
  }

  private async refresh(generation: number): Promise<void> {
    if (!this.isCurrentSchedule(generation)) {
      return;
    }

    this.cancelDelay = null;

    let failed = false;

    if (!this.paused) {
      try {
        await this.source.refreshData();
      } catch {
        failed = true;
      }
    }

    if (!this.isCurrentSchedule(generation)) {
      return;
    }

    if (failed && this.stopOnError) {
      this.setInterval(0);
    } else {
      this.scheduleRefresh(generation);
    }
  }
}
