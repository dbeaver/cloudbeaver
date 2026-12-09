/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import {
  ClientEventId,
  type ISessionEvent,
  type SessionEventId,
  type SessionEventSource,
  SessionEvents,
  SessionEventTopic,
  TopicEventHandler,
} from '@cloudbeaver/core-root';
import type { CbProjectsActiveEvent, CbProjectUpdateEvent as IProjectInfoEvent } from '@cloudbeaver/core-sdk';
import { isArraysEqual } from '@cloudbeaver/core-utils';

export type { IProjectInfoEvent };

export class ProjectInfoEventHandler extends TopicEventHandler<IProjectInfoEvent, ISessionEvent, SessionEventId, SessionEventTopic> {
  private lastActiveProjects: string[];

  constructor(sessionEventSource: SessionEventSource) {
    super(SessionEventTopic.CbProjects, sessionEventSource);
    this.lastActiveProjects = [];

    this.onInit.addHandler(() => {
      this.lastActiveProjects = [];
    });
  }

  setActiveProjects(projectIds: string[]): void {
    if (isArraysEqual(this.lastActiveProjects, projectIds)) {
      return;
    }

    this.emit<CbProjectsActiveEvent>({ id: ClientEventId.CbClientProjectsActive, projectIds });
    this.lastActiveProjects = projectIds;
  }

  map(event: ISessionEvent): IProjectInfoEvent {
    return event as IProjectInfoEvent;
  }
}

export class ProjectEvents extends Context.Service<ProjectEvents, ProjectInfoEventHandler>()('@cloudbeaver/core-projects/ProjectEvents') {
  static readonly layer = Layer.effect(
    ProjectEvents,
    Effect.gen(function* makeProjectEvents() {
      const source = yield* SessionEvents;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new ProjectInfoEventHandler(source)),
        handler => Effect.sync(() => source.onInit.removeNext(handler.onInit)),
      );
    }),
  );
}
