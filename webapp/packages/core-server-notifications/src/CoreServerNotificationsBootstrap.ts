/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap } from '@cloudbeaver/core-di';
import type { NotificationService } from '@cloudbeaver/core-events';
import type { SessionResource } from '@cloudbeaver/core-root';
import { CbServerEventId } from '@cloudbeaver/core-sdk';

import type { ServerNotificationsEventHandler } from './ServerNotificationsEventHandler.js';

export class CoreServerNotificationsBootstrap extends Bootstrap {
  private readonly unsubscribe: () => void;

  constructor(
    private readonly serverNotificationsEventHandler: ServerNotificationsEventHandler,
    private readonly notificationService: NotificationService,
    private readonly sessionResource: SessionResource,
  ) {
    super();
    this.unsubscribe = this.serverNotificationsEventHandler.onEvent(
      CbServerEventId.CbServerNotification,
      event => {
        this.notificationService.notify(event.options, event.type);
      },
      undefined,
      this.sessionResource,
    );
  }

  releaseSubscription(): void {
    this.unsubscribe();
  }
}
