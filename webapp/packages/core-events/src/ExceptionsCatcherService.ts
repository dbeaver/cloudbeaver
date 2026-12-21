/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';

import { NotificationService } from './NotificationService.js';

@injectable(() => [NotificationService])
export class ExceptionsCatcherService extends Bootstrap {
  baseCatcher: OnErrorEventHandler | null = null;

  private readonly ignored: string[] = [];
  private readonly messageTitle = 'Uncaught exception';

  constructor(private readonly notificationService: NotificationService) {
    super();
  }

  override register(): void {
    if (window.onerror === this.catcher) {
      return;
    }

    this.baseCatcher = window.onerror;
    window.onerror = this.catcher;
  }

  unsubscribe(): void {
    if (window.onerror === this.catcher) {
      window.onerror = this.baseCatcher;
    }
  }

  protected override dispose(): void {
    this.unsubscribe();
    this.baseCatcher = null;
  }

  ignore(message: string): void {
    this.ignored.push(message);
  }

  private readonly catcher = (event: Event | string, source?: string, lineno?: number, colno?: number, _error?: Error) => {
    if (_error) {
      this.notificationService.logException(_error, _error.name || this.messageTitle);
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
