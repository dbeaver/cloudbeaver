/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Bootstrap, inject } from '@cloudbeaver/core-di';
import { ServerNotificationsEventHandler } from './ServerNotificationsEventHandler.js';
import { NotificationService } from '@cloudbeaver/core-events';
import { SessionResource } from '@cloudbeaver/core-root';
import { CbServerEventId } from '@cloudbeaver/core-sdk';

export class CoreServerNotificationsBootstrap extends Bootstrap {
  private readonly serverNotificationsEventHandler = inject(ServerNotificationsEventHandler);
  private readonly notificationService = inject(NotificationService);
  private readonly sessionResource = inject(SessionResource);

  constructor() {
    super();

    this.serverNotificationsEventHandler.onEvent(
      CbServerEventId.CbServerNotification,
      event => {
        this.notificationService.notify(event.options, event.type);
      },
      undefined,
      this.sessionResource,
    );
  }
}
