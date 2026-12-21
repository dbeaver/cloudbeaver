/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { createAtom } from 'mobx';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfoResource } from '../../ConnectionInfoResource.js';
import { type ConnectionInfoOrigin, connectionOriginQuery } from '../state/connectionOriginQuery.js';
import type { IConnectionMetadataEntry } from '../state/makeConnectionMetadataQuery.js';

type Entry = IConnectionMetadataEntry<ConnectionInfoOrigin | undefined>;

/** Passive adapter for legacy form and cloud placeholder predicates. */
@injectable(() => [EffectCompatibilityBootstrap, ConnectionInfoResource])
export class ConnectionOrigins {
  private readonly observers = new WeakMap<Entry, ReturnType<typeof createAtom>>();

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {}

  get(key: IConnectionInfoParams): ConnectionInfoOrigin | undefined {
    const result = this.capture(key)?.read();

    return result?._tag === 'Success' && this.connectionInfoResource.get(key) ? result.value : undefined;
  }

  loader(key: IConnectionInfoParams): ILoadableState {
    const binding = this.capture(key);
    const read = () => binding?.read();
    const load = async (force: boolean) => {
      if (binding?.session.active) {
        await Effect.runPromise(binding.entry.read(force));
      }
    };

    return {
      get exception() {
        const result = read();

        return binding && result?._tag === 'Failure'
          ? new LoadingError(() => void Effect.runPromiseExit(binding.entry.retry(result)), undefined, { cause: Cause.squash(result.cause) })
          : null;
      },
      isLoaded: () => !binding?.session.active || read()?._tag === 'Success',
      isLoading: () => read()?.waiting === true,
      isError: () => read()?._tag === 'Failure',
      load: () => load(false),
      reload: () => load(true),
    };
  }

  private capture(key: IConnectionInfoParams) {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      return;
    }

    const entry = connectionOriginQuery.entry(session, key);
    let observer = this.observers.get(entry);

    if (!observer) {
      let release: (() => void) | undefined;
      const observation = createAtom(
        'ConnectionOrigins',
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

      observer = observation;
      this.observers.set(entry, observer);
    }

    return {
      entry,
      session,
      read: () => {
        observer.reportObserved();
        return session.active ? session.registry.get(entry.snapshot) : undefined;
      },
    };
  }
}
