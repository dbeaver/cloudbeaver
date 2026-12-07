/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Disposable, injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';

export const INACTIVE_PERIOD_TIME = 1000 * 60;

@injectable()
export class ClientActivityService extends Disposable {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  public isActive: boolean;
  public onActiveStateChange: IExecutor<boolean>;

  constructor() {
    super();
    this.updateActivity = this.updateActivity.bind(this);
    this.resetActivity = this.resetActivity.bind(this);

    this.isActive = false;
    this.onActiveStateChange = new Executor();
  }

  private setActivity(value: boolean) {
    this.isActive = value;
    this.onActiveStateChange.execute(value);
  }

  resetActivity(): void {
    if (!this.disposed) {
      this.setActivity(false);
      this.clearTimer();
    }
  }

  updateActivity(): void {
    if (this.disposed) {
      return;
    }

    this.setActivity(true);
    this.clearTimer();
    this.timer = setTimeout(this.resetActivity, INACTIVE_PERIOD_TIME);
  }

  protected override dispose(): void {
    this.disposed = true;
    this.isActive = false;
    this.clearTimer();
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
