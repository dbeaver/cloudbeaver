/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { ProjectInfoEventHandler } from '@cloudbeaver/core-projects';
import { ObjectSettingsEventHandler, WorkspaceConfigEventHandler } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Effect, type Scope } from 'effect';

import { ConnectionInfoEventHandler } from '../../ConnectionInfoEventHandler.js';
import { ConnectionStateEventHandler } from '../../ConnectionStateEventHandler.js';

interface Demand {
  count: number;
  readonly release: () => void;
}

@injectable(() => [
  ConnectionInfoEventHandler,
  ConnectionStateEventHandler,
  WorkspaceConfigEventHandler,
  ObjectSettingsEventHandler,
  ProjectInfoEventHandler,
])
export class ConnectionReadDemand {
  private readonly demands = new WeakMap<EffectSession, Demand>();

  constructor(
    private readonly info: ConnectionInfoEventHandler,
    private readonly state: ConnectionStateEventHandler,
    private readonly configuration: WorkspaceConfigEventHandler,
    private readonly settings: ObjectSettingsEventHandler,
    private readonly projects: ProjectInfoEventHandler,
  ) {}

  isRetained(session: EffectSession): boolean {
    return this.demands.has(session);
  }

  retain(session: EffectSession): Effect.Effect<unknown, never, Scope.Scope> {
    return Effect.acquireRelease(
      Effect.sync(() => this.acquire(session)),
      demand =>
        Effect.sync(() => {
          if (--demand.count === 0) {
            this.demands.delete(session);
            demand.release();
          }
        }),
    );
  }

  private acquire(session: EffectSession): Demand {
    const previous = this.demands.get(session);

    if (previous) {
      previous.count++;
      return previous;
    }

    const releases: Array<() => void> = [];
    const release = () => {
      for (const dispose of releases.reverse()) {
        dispose();
      }
    };

    try {
      releases.push(this.info.acquireDemand());
      releases.push(this.state.acquireDemand());
      releases.push(this.configuration.acquireDemand());
      releases.push(this.settings.acquireDemand());

      releases.push(this.projects.acquireDemand());
    } catch (error) {
      release();
      throw error;
    }

    const demand = { count: 1, release };
    this.demands.set(session, demand);

    return demand;
  }
}
