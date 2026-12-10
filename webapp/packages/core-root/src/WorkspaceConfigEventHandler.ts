/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import type { CbServerEvent } from '@cloudbeaver/core-sdk';
import { SessionEventSource, SessionEventTopic, type ISessionEvent } from './SessionEventSource.js';
import { TopicEventHandler } from './ServerEventEmitter/TopicEventHandler.js';

export class WorkspaceConfigEventHandler extends TopicEventHandler<CbServerEvent, ISessionEvent> {
  constructor() {
    super(SessionEventTopic.CbWorkspaceConfiguration, inject(SessionEventSource));
  }

  map(event: any) {
    return event;
  }
}
