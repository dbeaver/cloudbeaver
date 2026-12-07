/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { injectable } from '@cloudbeaver/core-di';
import { type ISessionEvent, type SessionEventId, SessionEventSource, TopicEventHandler } from '@cloudbeaver/core-root';
import { CbEventTopic, type WsaiChatMessageChunkEvent, type WsaiChatMessageErrorEvent, type WsaiChatMessageEvent } from '@cloudbeaver/core-sdk';

export type IAiChatMessageChunkEvent = WsaiChatMessageChunkEvent;
export type IAiChatMessageErrorEvent = WsaiChatMessageErrorEvent;
export type IAiChatMessageEvent = WsaiChatMessageEvent;

type Event = IAiChatMessageChunkEvent | IAiChatMessageErrorEvent | IAiChatMessageEvent;

@injectable(() => [SessionEventSource])
export class AIChatMessageEventHandler extends TopicEventHandler<Event, ISessionEvent<CbEventTopic>, SessionEventId, string> {
  private retired = false;

  constructor(private readonly sessionEventSource: SessionEventSource) {
    super(CbEventTopic.CbAi, sessionEventSource);
  }

  [Symbol.dispose](): void {
    if (!this.retired) {
      this.retired = true;
      this.sessionEventSource.onInit.removeNext(this.onInit);
    }
  }

  emitConfirmation(event: ISessionEvent<CbEventTopic>, current: () => boolean, onDispatch?: () => void): void {
    if (!this.retired) {
      this.sessionEventSource.emitIfCurrent({ ...event, topicId: CbEventTopic.CbAi }, () => !this.retired && current(), onDispatch);
    }
  }

  map(event: ISessionEvent<CbEventTopic>): Event {
    return event as Event;
  }
}
