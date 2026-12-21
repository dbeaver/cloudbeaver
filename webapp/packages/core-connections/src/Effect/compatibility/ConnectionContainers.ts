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
import type { ICatalogData, IObjectContainerParams, IStructContainers, ObjectContainer } from '../../ConnectionContainer.js';
import { connectionContainers } from '../state/connectionContainers.js';
import { connectionRowIdentity, connectionRowSnapshot } from '../state/ConnectionRows.js';
import type { IConnectionMetadataEntry } from '../state/makeConnectionMetadataQuery.js';

type Containers = IStructContainers | undefined;
type Entry = IConnectionMetadataEntry<Containers>;

@injectable(() => [EffectCompatibilityBootstrap])
export class ConnectionContainers {
  private readonly observations = new WeakMap<Entry, ReturnType<typeof createAtom>>();

  constructor(private readonly effects: EffectCompatibilityBootstrap) {}

  private forConnection(session: EffectSession, key: IObjectContainerParams): Entry {
    const entry = connectionContainers(session, key);

    if (!entry) {
      throw new Error('Connection containers are no longer available');
    }

    return entry;
  }

  get(key: IObjectContainerParams): Containers {
    const session = this.current;
    const result = session && this.read(session, key);

    return result?._tag === 'Success' && session?.registry.get(connectionRowSnapshot(connectionRowIdentity(key)))?.connected
      ? result.value
      : undefined;
  }

  getSchema(key: IConnectionInfoParams, schemaId: string): ObjectContainer | undefined {
    return this.get(key)?.schemaList.find(schema => schema.name === schemaId);
  }

  getCatalogData(key: IConnectionInfoParams, catalogId: string): ICatalogData | undefined {
    return this.get({ ...key, catalogId })?.catalogList.find(item => item.catalog.name === catalogId);
  }

  isLoading(key: IObjectContainerParams | null): boolean {
    const session = this.current;

    return !!(session && key && this.read(session, key).waiting);
  }

  async load(key: IObjectContainerParams): Promise<Containers> {
    const session = this.current;

    if (!session) {
      return undefined;
    }

    const entry = this.forConnection(session, key);
    const value = await Effect.runPromise(entry.read(session.registry.get(entry.snapshot)._tag === 'Failure'));

    return session.active && value ? structuredClone(value) : undefined;
  }

  loader(getKey: () => IObjectContainerParams | null): ILoadableState {
    const session = this.current;
    const read = () => {
      const key = getKey();
      return session?.active && key ? this.read(session, key) : undefined;
    };

    const load = async (force: boolean) => {
      const key = getKey();

      if (session?.active && key) {
        await Effect.runPromise(this.forConnection(session, key).read(force));
      }
    };

    return {
      isLoaded: () => read()?._tag === 'Success' || getKey() === null || !session?.active,
      isLoading: () => read()?.waiting === true,
      isError: () => read()?._tag === 'Failure',
      get exception() {
        const result = read();

        return result?._tag === 'Failure'
          ? new LoadingError(() => void load(true).catch(() => {}), undefined, { cause: Cause.squash(result.cause) })
          : null;
      },
      load: () => load(false),
      reload: () => load(true),
    };
  }

  private get current(): EffectSession | undefined {
    const session = this.effects.applicationIfInitialized?.current;

    return session?.active ? session : undefined;
  }

  private read(session: EffectSession, key: IObjectContainerParams) {
    const entry = this.forConnection(session, key);
    let observer = this.observations.get(entry);

    if (!observer) {
      let release: (() => void) | undefined;
      const observation = createAtom(
        'ConnectionContainers',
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
      this.observations.set(entry, observer);
    }

    observer.reportObserved();

    return session.registry.get(entry.snapshot);
  }
}
