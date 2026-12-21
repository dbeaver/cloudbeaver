/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { DatabaseConnectionNavigatorViewSettingsFragment } from '@cloudbeaver/core-sdk';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { createAtom } from 'mobx';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { cachedConnection } from '../state/connectionInventory.js';
import { type ConnectionNavigatorSettingsEntry, connectionNavigatorSettingsEntry } from '../state/ConnectionNavigatorSettingsEntry.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class ConnectionNavigatorSettings {
  private readonly observations = new WeakMap<ConnectionNavigatorSettingsEntry, ReturnType<typeof createAtom>>();

  constructor(private readonly effects: EffectCompatibilityBootstrap) {}

  get(key: IConnectionInfoParams): DatabaseConnectionNavigatorViewSettingsFragment | undefined {
    const entry = this.entry(key);
    const result = this.read(entry);

    return entry?.isLoadable && result?._tag === 'Success' && cachedConnection(entry.session, key) ? structuredClone(result.value) : undefined;
  }

  isLoaded(key: IConnectionInfoParams): boolean {
    return this.read(this.entry(key))?._tag === 'Success';
  }

  isOutdated(key: IConnectionInfoParams): boolean {
    return this.read(this.entry(key))?._tag === 'Initial';
  }

  async load(key: IConnectionInfoParams): Promise<DatabaseConnectionNavigatorViewSettingsFragment> {
    const entry = this.requireEntry(key);
    const result = this.read(entry);

    return await Effect.runPromise(entry.load(result?._tag === 'Failure'));
  }

  async update(
    key: IConnectionInfoParams,
    settings: Parameters<ConnectionNavigatorSettingsEntry['update']>[0],
    draftCurrent?: () => boolean,
  ): Promise<Effect.Success<ReturnType<ConnectionNavigatorSettingsEntry['update']>>> {
    return await Effect.runPromise(this.requireEntry(key).update(settings, draftCurrent));
  }

  loader(key: IConnectionInfoParams): ILoadableState {
    const entry = this.entry(key);
    const read = () => this.read(entry);
    const load = async (force: boolean) => {
      if (entry?.session.active) {
        await Effect.runPromise(entry.load(force));
      }
    };

    return {
      lazy: true,
      get exception() {
        const result = read();

        return result?._tag === 'Failure'
          ? new LoadingError(() => void load(true).catch(() => {}), undefined, { cause: Cause.squash(result.cause) })
          : null;
      },
      isLoaded: () => read()?._tag === 'Success',
      isError: () => read()?._tag === 'Failure',
      isLoading: () => read()?.waiting === true,
      isLoadable: () => {
        read();

        return entry?.isLoadable ?? false;
      },
      load: () => load(false),
      reload: () => load(true),
    };
  }

  private requireEntry(key: IConnectionInfoParams): ConnectionNavigatorSettingsEntry {
    const entry = this.entry(key);

    if (!entry) {
      throw new Error('The connection navigator settings session is no longer active');
    }

    return entry;
  }

  private entry({ projectId, connectionId }: IConnectionInfoParams): ConnectionNavigatorSettingsEntry | undefined {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      return undefined;
    }

    return connectionNavigatorSettingsEntry(session, { projectId, connectionId });
  }

  private read(entry: ConnectionNavigatorSettingsEntry | undefined) {
    if (!entry?.session.active) {
      return undefined;
    }

    const { registry } = entry.session;
    let observation = this.observations.get(entry);

    if (!observation) {
      let release: (() => void) | undefined;
      const observer = createAtom(
        'ConnectionNavigatorSettings',
        () => {
          release = registry.subscribe(entry.result, () => observer.reportChanged());
        },
        () => {
          release?.();
          release = undefined;
        },
      );

      observation = observer;
      this.observations.set(entry, observation);
    }

    observation.reportObserved();

    return registry.get(entry.result);
  }
}
