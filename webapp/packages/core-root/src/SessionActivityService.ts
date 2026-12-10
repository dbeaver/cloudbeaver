/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ClientActivityService } from '@cloudbeaver/core-client-activity';

import { SessionResource } from './SessionResource.js';

export const SESSION_TOUCH_TIME_PERIOD = 1000 * 60;

export class SessionActivityService {
  static readonly inject = [ClientActivityService, SessionResource] as const;

  private touchSessionTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly clientActivityService: ClientActivityService,
    private readonly sessionResource: SessionResource,
  ) {
    this.notifyClientActivity = this.notifyClientActivity.bind(this);
    this.clientActivityService.onActiveStateChange.addHandler(this.notifyClientActivity);
  }

  private notifyClientActivity() {
    if (this.touchSessionTimer || !this.clientActivityService.isActive) {
      return;
    }

    this.sessionResource.pingSession();

    this.touchSessionTimer = setTimeout(() => {
      if (this.touchSessionTimer) {
        clearTimeout(this.touchSessionTimer);
        this.touchSessionTimer = null;
      }
    }, SESSION_TOUCH_TIME_PERIOD);
  }
}
