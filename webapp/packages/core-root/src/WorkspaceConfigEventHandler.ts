/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import type { CbServerEvent } from '@cloudbeaver/core-sdk';
import { TopicEventHandler } from './ServerEventEmitter/TopicEventHandler.js';
import { type ISessionEvent, ServerEventId, SessionEventSource, SessionEventTopic } from './SessionEventSource.js';

interface IWorkspaceConfigurationIngress {
  readonly current: () => boolean;
  readonly receive: (event: CbServerEvent, current: () => boolean) => void;
}

@injectable(() => [SessionEventSource])
export class WorkspaceConfigEventHandler extends TopicEventHandler<CbServerEvent, ISessionEvent> {
  private ingress?: IWorkspaceConfigurationIngress;

  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbWorkspaceConfiguration, sessionEventSource);
  }

  map(event: any) {
    return event;
  }

  bindIngress(current: IWorkspaceConfigurationIngress['current'], receive: IWorkspaceConfigurationIngress['receive']): () => void {
    if (this.ingress?.current()) {
      throw new Error('Workspace configuration ingress is already bound');
    }

    const binding = { current, receive };
    this.ingress = binding;

    return () => {
      if (this.ingress === binding) {
        this.ingress = undefined;
      }
    };
  }

  receiveConfigurationChanges(fallback: (event: CbServerEvent) => void): () => void {
    return this.onEvent(ServerEventId.CbWorkspaceConfigChanged, event => {
      const binding = this.ingress;

      if (binding?.current()) {
        binding.receive(event, () => this.ingress === binding && binding.current());
      } else {
        fallback(event);
      }
    });
  }
}
