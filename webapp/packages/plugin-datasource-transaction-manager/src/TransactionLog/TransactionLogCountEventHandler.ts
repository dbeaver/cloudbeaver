/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ISessionEvent, type SessionEventId, SessionEventSource, SessionEventTopic, TopicEventHandler } from '@cloudbeaver/core-root';
import type { WsTransactionalCountEvent } from '@cloudbeaver/core-sdk';

export type IWsTransactionCountEvent = WsTransactionalCountEvent;

type TransactionCountEvent = IWsTransactionCountEvent;

export class TransactionLogCountEventHandler extends TopicEventHandler<TransactionCountEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  static readonly inject = [SessionEventSource] as const;

  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbTransaction, sessionEventSource);
  }

  map(event: any): TransactionCountEvent {
    return event;
  }
}
