/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';

@injectable()
export class WindowEventsService extends Bootstrap {
  readonly onFocusChange: IExecutor<boolean> = new Executor();
  private listeners?: AbortController;

  override register(): void {
    if (!this.listeners) {
      this.listeners = new AbortController();
      const { signal } = this.listeners;
      window.addEventListener('focus', () => void this.onFocusChange.execute(true), { signal });
      window.addEventListener('blur', () => void this.onFocusChange.execute(false), { signal });
    }
  }

  protected override dispose(): void {
    this.listeners?.abort();
    this.listeners = undefined;
  }
}
