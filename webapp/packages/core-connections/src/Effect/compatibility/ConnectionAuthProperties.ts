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
import { createAtom } from 'mobx';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { type ConnectionInfoAuthProperties, connectionAuthPropertiesQuery } from '../state/connectionAuthPropertiesQuery.js';
import type { IConnectionMetadataEntry } from '../state/makeConnectionMetadataQuery.js';

type Entry = IConnectionMetadataEntry<ConnectionInfoAuthProperties | undefined>;

@injectable(() => [EffectCompatibilityBootstrap])
export class ConnectionAuthProperties {
  private readonly observers = new WeakMap<Entry, ReturnType<typeof createAtom>>();

  constructor(private readonly effects: EffectCompatibilityBootstrap) {}

  get(key: IConnectionInfoParams): ConnectionInfoAuthProperties | undefined {
    const result = this.capture(key)?.read();

    return result?._tag === 'Success' ? result.value : undefined;
  }

  loader(key: IConnectionInfoParams): ILoadableState {
    const captured = this.capture(key);
    const read = () => captured?.read();
    const load = async (refresh: boolean) => {
      if (captured?.session.active) {
        await Effect.runPromise(captured.entry.read(refresh));
      }
    };

    return {
      lazy: true,
      get exception() {
        const state = read();

        return state?._tag === 'Failure'
          ? new LoadingError(() => captured && void Effect.runPromiseExit(captured.entry.retry(state)), undefined, {
              cause: Cause.squash(state.cause),
            })
          : null;
      },
      isLoaded: () => read()?._tag === 'Success',
      isLoading: () => read()?.waiting === true,
      isError: () => read()?._tag === 'Failure',
      load: () => load(false),
      reload: () => load(true),
    };
  }

  private capture(key: IConnectionInfoParams) {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      return undefined;
    }

    const entry = connectionAuthPropertiesQuery.entry(session, key);
    const observation = this.observe(session, entry);

    return {
      entry,
      session,
      read: () => {
        observation.reportObserved();

        return session.active ? session.registry.get(entry.snapshot) : undefined;
      },
    };
  }

  private observe(session: EffectSession, entry: Entry): ReturnType<typeof createAtom> {
    const existing = this.observers.get(entry);

    if (existing) {
      return existing;
    }

    let release: (() => void) | undefined;
    const observation = createAtom(
      'ConnectionAuthProperties',
      () => {
        if (session.active) {
          release = session.registry.subscribe(entry.snapshot, () => observation.reportChanged());
        }
      },
      () => {
        release?.();
        release = undefined;
      },
    );

    this.observers.set(entry, observation);

    return observation;
  }
}
