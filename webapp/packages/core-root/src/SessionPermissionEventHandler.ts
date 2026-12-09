/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { CbSubjectPermissionUpdateEvent as ISessionPermissionEvent } from '@cloudbeaver/core-sdk';

import type { Unsubscribe } from './ServerEventEmitter/IServerEventEmitter.js';
import { TopicEventHandler } from './ServerEventEmitter/TopicEventHandler.js';
import { type ISessionEvent, type SessionEventId, type SessionEventSource, ServerEventId, SessionEventTopic } from './SessionEventSource.js';
import type { SessionResource } from './SessionResource.js';

export type { ISessionPermissionEvent };

export class SessionPermissionEventHandler extends TopicEventHandler<ISessionPermissionEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbSubjectPermissions, sessionEventSource);
  }

  onPermissionsUpdated(session: SessionResource, onUpdate: () => void): Unsubscribe {
    return this.onEvent(ServerEventId.CbSubjectPermissionsUpdated, onUpdate, undefined, session);
  }

  map(event: ISessionEvent): ISessionPermissionEvent {
    return event as ISessionPermissionEvent;
  }
}
