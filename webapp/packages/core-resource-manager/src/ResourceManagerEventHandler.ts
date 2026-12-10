/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ISessionEvent, type SessionEventId, SessionEventSource, SessionEventTopic, TopicEventHandler } from '@cloudbeaver/core-root';
import type { CbrmEvent as IResourceManagerEvent } from '@cloudbeaver/core-sdk';

export class ResourceManagerEventHandler extends TopicEventHandler<IResourceManagerEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  static readonly inject = [SessionEventSource] as const;

  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbScripts, sessionEventSource);
  }

  map(event: any): IResourceManagerEvent {
    return event;
  }
}
