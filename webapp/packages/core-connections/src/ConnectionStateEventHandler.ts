/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import {
  type ISessionEvent,
  ServerEventId,
  type SessionEventId,
  SessionEventSource,
  SessionEventTopic,
  TopicEventHandler,
} from '@cloudbeaver/core-root';
import type { WsDataSourceConnectEvent, WsDataSourceDisconnectEvent } from '@cloudbeaver/core-sdk';

export type IWsDataSourceDisconnectEvent = WsDataSourceDisconnectEvent;
export type IWsDataSourceConnectEvent = WsDataSourceConnectEvent;

type ConnectionStateEvent = IWsDataSourceConnectEvent | IWsDataSourceDisconnectEvent;
type InvalidateConnectionState = (event: ConnectionStateEvent) => void;

interface IConnectionStateRetirement {
  readonly current: () => boolean;
  readonly retire: (event: ConnectionStateEvent) => boolean;
  readonly invalidate?: InvalidateConnectionState;
}

@injectable(() => [SessionEventSource])
export class ConnectionStateEventHandler extends TopicEventHandler<ConnectionStateEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  private retirement?: IConnectionStateRetirement;

  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbDatasourceConnection, sessionEventSource);
  }

  map(event: any): ConnectionStateEvent {
    return event;
  }

  bindRetirement(current: () => boolean, retire: (event: ConnectionStateEvent) => boolean, invalidate?: InvalidateConnectionState): () => void {
    if (this.retirement?.current()) {
      throw new Error('Connection state retirement is already bound');
    }

    const binding = { current, retire, invalidate };
    this.retirement = binding;

    return () => {
      if (this.retirement === binding) {
        this.retirement = undefined;
      }
    };
  }

  retireBeforeInvalidation(event: ConnectionStateEvent): boolean {
    const binding = this.retirement;

    return !binding?.current() || this.retireCurrent(binding, event);
  }

  receiveStateChanges(fallback: InvalidateConnectionState): () => void {
    return this.on(
      event => {
        const binding = this.retirement;

        if (!binding?.current()) {
          fallback(event);
        } else if (this.retireCurrent(binding, event)) {
          const invalidate = binding.invalidate ?? fallback;
          invalidate(event);
        }
      },
      undefined,
      event => event.id === ServerEventId.CbDatasourceConnected || event.id === ServerEventId.CbDatasourceDisconnected,
    );
  }

  private retireCurrent(binding: IConnectionStateRetirement, event: ConnectionStateEvent): boolean {
    return binding.retire(event) && this.retirement === binding && binding.current();
  }
}
