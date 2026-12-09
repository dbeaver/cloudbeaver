/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Bootstrap } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';

export class WindowEventsService extends Bootstrap {
  readonly onFocusChange: IExecutor<boolean>;
  private registered = false;
  private readonly onFocus = () => this.onFocusChange.execute(true);
  private readonly onBlur = () => this.onFocusChange.execute(false);

  constructor() {
    super();
    this.onFocusChange = new Executor();
  }

  override register(): void {
    if (this.registered) {
      return;
    }

    window.addEventListener('focus', this.onFocus);
    window.addEventListener('blur', this.onBlur);
    this.registered = true;
  }

  override dispose(): void {
    if (!this.registered) {
      return;
    }

    window.removeEventListener('focus', this.onFocus);
    window.removeEventListener('blur', this.onBlur);
    this.registered = false;
  }
}

export class WindowFocusEvents extends Context.Service<WindowFocusEvents, WindowEventsService>()('@cloudbeaver/core-root/WindowFocusEvents') {
  static readonly layer = Layer.effect(
    WindowFocusEvents,
    Effect.acquireRelease(
      Effect.sync(() => new WindowEventsService()),
      events => Effect.sync(() => events.dispose()),
    ),
  );
}
