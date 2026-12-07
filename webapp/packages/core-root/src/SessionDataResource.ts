/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import { CachedResourceParamKey, type CachedResource, type ResourceKey } from '@cloudbeaver/core-resource';
import { Atom } from 'effect/reactivity';

import { EffectCompatibilityBootstrap } from './Effect/compatibility/EffectCompatibilityBootstrap.js';
import { SessionProjectionSuperseded } from './Effect/compatibility/errors/SessionProjectionSuperseded.js';
import type { EffectSession } from './Effect/lifecycle/EffectSession.js';
import { SessionResource } from './SessionResource.js';

const readiness = Atom.make({ revision: 0, accepted: -1 }).pipe(Atom.keepAlive);
export const sessionReadinessRevision = Atom.map(readiness, state => state.revision);

/** Compatibility signals for the session prerequisite. Server state is owned by the session. */
@injectable(() => [SessionResource, EffectCompatibilityBootstrap])
export class SessionDataResource {
  readonly onDataUpdate = new SyncExecutor<ResourceKey<void>>();
  readonly onDataOutdated = new SyncExecutor<ResourceKey<void>>();
  readonly onRefresh = new SyncExecutor<ResourceKey<void>>();
  private readonly flights = new WeakMap<EffectSession, { forced: boolean; result: Promise<null> }>();

  constructor(
    private readonly sessionResource: SessionResource,
    private readonly runtime: EffectCompatibilityBootstrap,
  ) {}

  attachInvalidation(): () => void {
    const invalidate = () => {
      const session = this.runtime.applicationIfInitialized?.current;

      if (session?.active) {
        this.invalidate(session);
      } else {
        this.notify(this.onDataOutdated);
      }
    };
    this.sessionResource.onDataOutdated.addHandler(invalidate);

    return () => this.sessionResource.onDataOutdated.removeHandler(invalidate);
  }

  load(): Promise<null> {
    return this.read(false);
  }

  refresh(): Promise<null> {
    return this.read(true);
  }

  preload<TKey>(resource: CachedResource<any, any, TKey, any, any>): this {
    resource.before(async () => {
      await this.load();
    });

    return this;
  }

  outdateResource<TKey>(resource: CachedResource<any, any, TKey, any, any>, map?: (key: ResourceKey<void>) => ResourceKey<TKey>): this {
    this.onDataOutdated.addHandler(key => resource.markOutdated(map ? map(key) : undefined));

    return this;
  }

  private read(forced: boolean): Promise<null> {
    const application = this.runtime.applicationIfInitialized;
    const session = application?.current;

    if (!application || !session?.active) {
      return Promise.reject(new SessionProjectionSuperseded({ incarnation: session?.incarnation ?? null }));
    }

    const { registry } = session;
    const initial = registry.get(readiness);
    const pending = this.flights.get(session);

    if (pending && (pending.forced || !forced)) {
      return pending.result;
    }

    if (!forced && initial.accepted === initial.revision) {
      return Promise.resolve(null);
    }

    const assertCurrent = () => {
      if (!session.active || application.current !== session) {
        throw new SessionProjectionSuperseded({ incarnation: session.incarnation });
      }
    };
    const result: Promise<null> = Promise.resolve().then(async () => {
      try {
        while (true) {
          assertCurrent();
          const requested = registry.get(readiness).revision;
          await this.sessionResource.load();
          assertCurrent();

          const latest = this.flights.get(session);

          if (latest && latest.result !== result) {
            return await latest.result;
          }

          const state = registry.get(readiness);

          if (!forced && state.accepted === state.revision) {
            return null;
          }

          if (state.revision !== requested) {
            continue;
          }

          const revision = forced ? this.invalidate(session, true) : requested;
          assertCurrent();

          if (registry.get(readiness).revision !== revision) {
            throw new SessionProjectionSuperseded({ incarnation: session.incarnation });
          }

          registry.set(readiness, { revision, accepted: revision });
          this.notify(this.onDataUpdate);
          return null;
        }
      } finally {
        if (this.flights.get(session)?.result === result) {
          this.flights.delete(session);
        }
      }
    });
    this.flights.set(session, { forced, result });

    return result;
  }

  private invalidate(session: EffectSession, forced = false): number {
    const { registry } = session;
    const state = registry.get(readiness);
    const revision = state.revision + 1;
    registry.set(readiness, { ...state, revision });

    if (forced) {
      this.notify(this.onRefresh);
    }

    this.notify(this.onDataOutdated);

    return revision;
  }

  private notify(executor: SyncExecutor<ResourceKey<void>>): void {
    try {
      executor.execute(CachedResourceParamKey);
    } catch (error) {
      console.error(error);
    }
  }
}
