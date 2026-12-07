/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import type { WsObjectSettingsEvent } from '@cloudbeaver/core-sdk';

import { TopicEventHandler } from './ServerEventEmitter/TopicEventHandler.js';
import { type ISessionEvent, ServerEventId, type SessionEventId, SessionEventSource, SessionEventTopic } from './SessionEventSource.js';

export type IObjectSettingsEvent = WsObjectSettingsEvent;

interface IObjectSettingsIngress {
  readonly current: () => boolean;
  readonly receive: (event: IObjectSettingsEvent, current: () => boolean) => void;
}

@injectable(() => [SessionEventSource])
export class ObjectSettingsEventHandler extends TopicEventHandler<IObjectSettingsEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  private ingress?: IObjectSettingsIngress;

  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbObjectSettings, sessionEventSource);
  }

  map(event: any): IObjectSettingsEvent {
    return event;
  }

  bindIngress(current: IObjectSettingsIngress['current'], receive: IObjectSettingsIngress['receive']): () => void {
    if (this.ingress?.current()) {
      throw new Error('Object settings ingress is already bound');
    }

    const binding = { current, receive };
    this.ingress = binding;

    return () => {
      if (this.ingress === binding) {
        this.ingress = undefined;
      }
    };
  }

  receiveSettingsChanges(fallback: (event: IObjectSettingsEvent) => Promise<void>): () => void {
    return this.on(
      event => {
        const binding = this.ingress;

        if (binding?.current()) {
          return binding.receive(event, () => this.ingress === binding && binding.current());
        }

        return fallback(event);
      },
      undefined,
      event => event.id === ServerEventId.CbObjectSettingsUpdated || event.id === ServerEventId.CbObjectSettingsDeleted,
    );
  }
}
