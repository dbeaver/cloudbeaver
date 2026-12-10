/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { inject } from '@cloudbeaver/core-di';
import { type ISessionEvent, type SessionEventId, SessionEventSource, SessionEventTopic, TopicEventHandler } from '@cloudbeaver/core-root';
import type { WsNavigatorMetadataChangedEvent } from '@cloudbeaver/core-sdk';

export class NavMetadataEventHandler extends TopicEventHandler<WsNavigatorMetadataChangedEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor() {
    super(SessionEventTopic.CbNavigatorMetadata, inject(SessionEventSource));
  }

  protected map(event: WsNavigatorMetadataChangedEvent): WsNavigatorMetadataChangedEvent {
    return event;
  }
}
