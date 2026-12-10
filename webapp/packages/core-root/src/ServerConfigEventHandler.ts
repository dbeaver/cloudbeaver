/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import type { CbConfigEvent as IServerConfigEvent } from '@cloudbeaver/core-sdk';

import { TopicEventHandler } from './ServerEventEmitter/TopicEventHandler.js';
import { type ISessionEvent, SessionEventSource, SessionEventTopic } from './SessionEventSource.js';

export { type IServerConfigEvent };

export class ServerConfigEventHandler extends TopicEventHandler<IServerConfigEvent, ISessionEvent> {
  constructor() {
    super(SessionEventTopic.CbConfig, inject(SessionEventSource));
  }

  map(event: any) {
    return event;
  }
}
