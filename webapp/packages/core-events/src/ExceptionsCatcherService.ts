/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { Bootstrap } from '@cloudbeaver/core-di';

import { Notifications, type NotificationService } from './NotificationService.js';

export class ExceptionsCatcherService extends Bootstrap {
  baseCatcher: OnErrorEventHandler | null = null;

  private readonly ignored: string[] = [];
  private readonly messageTitle = 'Uncaught exception';

  constructor(private readonly notificationService: NotificationService) {
    super();
  }

  override register(): void {
    this.baseCatcher = window.onerror;
    window.onerror = this.catcher;
  }

  unsubscribe() {
    if (window.onerror === this.catcher) {
      window.onerror = this.baseCatcher;
    }
  }

  ignore(message: string) {
    this.ignored.push(message);
  }

  private readonly catcher = (event: Event | string, source?: string, lineno?: number, colno?: number, _error?: Error) => {
    if (_error) {
      this.notificationService.logException(_error, 
      _error.name || this.messageTitle);
    } else {
      const message = String(event);
      this.notificationService.logError({
        title: this.messageTitle,
        message,
        isSilent: this.ignored.includes(message),
      });
    }

    console.error(_error);

    if (this.baseCatcher) {
      return this.baseCatcher(event, source, lineno, colno, _error);
    }

    return true;
  };
}

export class ExceptionCapture extends Context.Service<ExceptionCapture, Effect.Effect<ExceptionsCatcherService>>()(
  '@cloudbeaver/core-events/ExceptionCapture',
) {
  static readonly layer = Layer.effect(
    ExceptionCapture,
    Effect.gen(function* makeExceptionCapture() {
      const notifications = yield* Notifications;
      const scope = yield* Effect.scope;

      return yield* Effect.cached(
        Effect.acquireRelease(
          Effect.map(notifications.service, service => new ExceptionsCatcherService(service)),
          catcher => Effect.sync(() => catcher.unsubscribe()),
        ).pipe(Scope.provide(scope)),
      );
    }),
  );
}
