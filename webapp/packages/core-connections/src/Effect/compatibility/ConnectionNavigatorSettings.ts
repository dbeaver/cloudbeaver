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
import type { DatabaseConnectionNavigatorViewSettingsFragment } from '@cloudbeaver/core-sdk';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';
import { createAtom } from 'mobx';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfoResource } from '../../ConnectionInfoResource.js';
import { ConnectionNavigatorSettingsEntry } from '../state/ConnectionNavigatorSettingsEntry.js';

@injectable(() => [EffectCompatibilityBootstrap, ConnectionInfoResource])
export class ConnectionNavigatorSettings {
  private readonly sessions = new WeakMap<EffectSession, Map<string, ConnectionNavigatorSettingsEntry>>();
  private readonly observations = new WeakMap<ConnectionNavigatorSettingsEntry, ReturnType<typeof createAtom>>();

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {}

  get(key: IConnectionInfoParams): DatabaseConnectionNavigatorViewSettingsFragment | undefined {
    const entry = this.entry(key);
    const result = this.read(entry);

    return entry?.isLoadable && result?._tag === 'Success' && this.connectionInfoResource.get(key) ? structuredClone(result.value) : undefined;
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

    return await entry.load(result?._tag === 'Failure');
  }

  async update(
    key: IConnectionInfoParams,
    settings: Parameters<ConnectionNavigatorSettingsEntry['update']>[0],
  ): ReturnType<ConnectionNavigatorSettingsEntry['update']> {
    return await this.requireEntry(key).update(settings);
  }

  loader(key: IConnectionInfoParams): ILoadableState {
    const entry = this.entry(key);
    const read = () => this.read(entry);
    const load = async (force: boolean) => {
      if (entry?.session.active) {
        await entry.load(force);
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

    let entries = this.sessions.get(session);

    if (!entries) {
      entries = new Map();
      this.sessions.set(session, entries);
    }

    const id = JSON.stringify([projectId, connectionId]);
    let entry = entries.get(id);

    if (!entry) {
      entry = new ConnectionNavigatorSettingsEntry(session, this.connectionInfoResource, { projectId, connectionId });
      entries.set(id, entry);
    }

    return entry;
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
