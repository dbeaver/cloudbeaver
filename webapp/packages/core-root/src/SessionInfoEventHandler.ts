/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { type CbClientEvent, type WsSessionStateEvent as ISessionStateEvent } from '@cloudbeaver/core-sdk';

import { TopicEventHandler } from './ServerEventEmitter/TopicEventHandler.js';
import { ClientEventId, type ISessionEvent, type SessionEventId, SessionEventSource, SessionEventTopic } from './SessionEventSource.js';

export { type ISessionStateEvent };

@injectable(() => [SessionEventSource])
export class SessionInfoEventHandler extends TopicEventHandler<ISessionStateEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor(private readonly sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbSession, sessionEventSource);
  }

  pingSession(isCurrent: () => boolean): void {
    const event: CbClientEvent = { id: ClientEventId.CbClientSessionPing, topicId: SessionEventTopic.CbSession };
    this.sessionEventSource.emitIfCurrent(event, isCurrent);
  }

  map(event: any): ISessionStateEvent {
    return event;
  }
}
