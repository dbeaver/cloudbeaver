/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { type ISessionEvent, type SessionEventId, SessionEventSource, SessionEventTopic, TopicEventHandler } from '@cloudbeaver/core-root';
import type { CbDatasourceEvent as IConnectionInfoEvent } from '@cloudbeaver/core-sdk';

export type { IConnectionInfoEvent };

export class ConnectionInfoEventHandler extends TopicEventHandler<IConnectionInfoEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor() {
    super(SessionEventTopic.CbDatasource, inject(SessionEventSource));
  }

  map(event: any): IConnectionInfoEvent {
    return event;
  }
}
