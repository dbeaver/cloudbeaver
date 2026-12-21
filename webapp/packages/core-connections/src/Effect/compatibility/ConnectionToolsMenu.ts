/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { createAtom } from 'mobx';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { cachedConnection } from '../state/connectionInventory.js';
import { type ConnectionTools, connectionToolsQuery, type IConnectionToolsQuery } from '../state/connectionToolsQuery.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class ConnectionToolsMenu {
  private readonly observations = new WeakMap<IConnectionToolsQuery, ReturnType<typeof createAtom>>();

  constructor(private readonly effects: EffectCompatibilityBootstrap) {}

  get session(): EffectSession | undefined {
    const session = this.effects.applicationIfInitialized?.current;
    return session?.active ? session : undefined;
  }

  connected(key: IConnectionInfoParams): boolean {
    const captured = this.capture(key);
    captured?.read();

    return !!captured && cachedConnection(captured.session, key)?.connected === true;
  }

  get(key: IConnectionInfoParams): ConnectionTools | null {
    const captured = this.capture(key);

    return captured ? AsyncResult.getOrElse(captured.read(), () => null) : null;
  }

  loader(key: IConnectionInfoParams): ILoadableState {
    const captured = this.capture(key);
    const read = () => captured?.read() ?? AsyncResult.success(null);
    const load = async () => {
      if (captured?.session.active) {
        await Effect.runPromise(captured.query.read());
      }
    };

    const reload = async () => {
      if (captured?.session.active) {
        await Effect.runPromise(captured.query.read(true));
      }
    };

    return {
      lazy: true,
      get exception() {
        const result = read();

        return captured && result._tag === 'Failure'
          ? new LoadingError(() => void Effect.runPromiseExit(captured.query.retry(result)), undefined, { cause: Cause.squash(result.cause) })
          : null;
      },
      isLoading: () => read().waiting,
      isLoaded: () => read()._tag === 'Success',
      isError: () => read()._tag === 'Failure',
      load,
      reload,
    };
  }

  private capture(key: IConnectionInfoParams) {
    const session = this.session;

    if (!session?.active) {
      return null;
    }

    const query = connectionToolsQuery(session, key);
    const observation = this.observe(session, query);

    return {
      query,
      session,
      read: () => {
        observation.reportObserved();

        return session.active ? session.registry.get(query.snapshot) : AsyncResult.success(null);
      },
    };
  }

  private observe(session: EffectSession, query: IConnectionToolsQuery): ReturnType<typeof createAtom> {
    const existing = this.observations.get(query);

    if (existing) {
      return existing;
    }

    let release: (() => void) | undefined;
    const observation = createAtom(
      'ConnectionToolsMenu',
      () => {
        if (session.active) {
          release = session.registry.subscribe(query.snapshot, () => observation.reportChanged());
        }
      },
      () => {
        release?.();
        release = undefined;
      },
    );

    this.observations.set(query, observation);

    return observation;
  }
}
