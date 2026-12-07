/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ServerNotificationsEventHandler } from './ServerNotificationsEventHandler.js';
import { NotificationService } from '@cloudbeaver/core-events';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { retainSessionTopic } from '@cloudbeaver/core-root/Effect/compatibility/retainSessionTopic.js';
import { CbServerEventId } from '@cloudbeaver/core-sdk';

@injectable(() => [ServerNotificationsEventHandler, NotificationService, EffectCompatibilityBootstrap])
export class CoreServerNotificationsBootstrap extends Bootstrap {
  private release?: () => void;
  constructor(
    private readonly serverNotificationsEventHandler: ServerNotificationsEventHandler,
    private readonly notificationService: NotificationService,
    private readonly runtime: EffectCompatibilityBootstrap,
  ) {
    super();
  }

  override load(): void {
    this.release ??= retainSessionTopic(this.runtime.application, isCurrent => {
      const stop = this.serverNotificationsEventHandler.onEvent(CbServerEventId.CbServerNotification, event => {
        if (isCurrent()) {
          this.notificationService.notify(event.options, event.type);
        }
      });
      const release = this.serverNotificationsEventHandler.acquireDemand();

      return () => {
        stop();
        release();
      };
    });
  }

  protected override dispose(): void {
    this.release?.();
  }
}
