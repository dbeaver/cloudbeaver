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
import type { ServerConfigFragment } from '@cloudbeaver/core-sdk';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { Cause, Option } from 'effect';
import { AsyncResult, type Atom } from 'effect/reactivity';
import { createAtom, runInAction } from 'mobx';

import { ServerConfigurationBootstrap } from './ServerConfiguration/compatibility/ServerConfigurationBootstrap.js';
import type { ConfigurationSession } from './ServerConfiguration/compatibility/ConfigurationSession.js';
import { ConfigurationSynchronizationFailed } from './ServerConfiguration/compatibility/errors/ConfigurationSynchronizationFailed.js';
import type { ConfigurationCommand } from './ServerConfiguration/state/ConfigurationCommand.js';
import type { ServerConfigurationState } from './ServerConfiguration/state/createServerConfigurationState.js';

export const FEATURE_GIT_ID = 'git';
export const FEATURE_AI_ID = 'ai';

export type ServerConfig = ServerConfigFragment;
type ConfigurationResult = Atom.Type<ServerConfigurationState['query']>;
type ConfigurationValue = Awaited<ReturnType<ServerConfigurationBootstrap['readSnapshot']>>;

@injectable(() => [ServerConfigurationBootstrap])
export class ServerConfigResource {
  readonly onDataUpdate = new SyncExecutor<ResourceKey<void>>();
  readonly onDataOutdated = new SyncExecutor<ResourceKey<void>>();
  readonly onDataReset = new SyncExecutor();
  readonly onDisplayChange = new SyncExecutor();
  private readonly observation = createAtom('Server configuration display');
  private readonly rows = new WeakMap<ConfigurationValue, ServerConfig>();
  private readResult?: () => ConfigurationResult | null;

  constructor(private readonly configuration: ServerConfigurationBootstrap) {}

  get data(): ServerConfig | null {
    const result = this.result;
    const value = result && Option.getOrNull(AsyncResult.value(result));

    return value && this.toDisplay(value);
  }

  isLoaded(): boolean {
    return this.data !== null;
  }

  isOutdated(): boolean {
    const result = this.result;

    return this.isResultOutdated(result);
  }

  capture(session: ConfigurationSession): {
    isLoaded: () => boolean;
    isOutdated: () => boolean;
    accepts: (value: ConfigurationValue) => boolean;
    read: (signal?: AbortSignal) => Promise<ConfigurationValue>;
  } {
    const snapshot = () => {
      this.observation.reportObserved();
      return session.active ? session.effectSession.registry.get(session.query) : null;
    };

    return {
      isLoaded: () => {
        const result = snapshot();
        return result !== null && Option.isSome(AsyncResult.value(result));
      },
      isOutdated: () => this.isResultOutdated(snapshot()),
      accepts: value => {
        const result = snapshot();
        return result?._tag === 'Success' && !result.waiting && result.value === value;
      },
      read: signal => session.readSnapshot(false, signal),
    };
  }

  load(_key?: void): Promise<ServerConfig> {
    return this.read(false);
  }

  refresh(_key?: void): Promise<ServerConfig> {
    return this.read(true);
  }

  loaderState(): ILoadableState {
    const result = () => this.result;

    return {
      get exception() {
        const current = result();

        if (current?._tag !== 'Failure' || current.waiting || Cause.hasInterruptsOnly(current.cause)) {
          return null;
        }

        const error = Cause.squash(current.cause);

        return error instanceof Error ? error : new Error(String(error));
      },
      isError() {
        return this.exception !== null;
      },
      isLoaded: () => this.isLoaded(),
      isOutdated: () => this.isOutdated(),
      isLoading: () => result()?.waiting === true,
      load: async () => {
        await this.load();
      },
      reload: async () => {
        await this.refresh();
      },
    };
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

  applyDisplayModeOverrides(overrides: Partial<Pick<ServerConfig, 'distributed' | 'configurationMode'>>): void {
    const display = this.data;

    if (!display) {
      return;
    }

    runInAction(() => {
      if (overrides.distributed !== undefined) {
        display.distributed = overrides.distributed;
      }

      if (overrides.configurationMode !== undefined) {
        display.configurationMode = overrides.configurationMode;
      }

      this.observation.reportChanged();
      this.onDisplayChange.execute();
    });
  }

  get redirectOnFederatedAuth(): boolean {
    return this.data?.redirectOnFederatedAuth ?? false;
  }

  get serverVersion(): string {
    return this.data?.version || '';
  }

  get workspaceId(): string {
    return this.data?.workspaceId || '';
  }

  get distributed(): boolean {
    return this.data?.distributed || false;
  }

  get configurationMode(): boolean {
    return !!this.data?.configurationMode;
  }

  get adminCredentialsSaveEnabled(): boolean {
    return this.data?.adminCredentialsSaveEnabled ?? false;
  }

  get publicCredentialsSaveEnabled(): boolean {
    return this.data?.publicCredentialsSaveEnabled ?? false;
  }

  get dbUserPasswordChangeEnabled(): boolean {
    return this.data?.dbUserPasswordChangeEnabled ?? false;
  }

  get anonymousAccessEnabled(): boolean {
    return this.data?.anonymousAccessEnabled ?? false;
  }

  get enabledFeatures(): string[] {
    return this.data?.enabledFeatures || [];
  }

  get enabledAuthProviders(): string[] {
    return this.data?.enabledAuthProviders || [];
  }

  get disabledDrivers(): string[] {
    return this.data?.disabledDrivers || [];
  }

  get credentialsSaveEnabled(): boolean {
    return this.data?.adminCredentialsSaveEnabled ?? false;
  }

  get userCredentialsSaveEnabled(): boolean {
    return this.data?.publicCredentialsSaveEnabled ?? false;
  }

  get resourceManagerEnabled() {
    return this.data?.resourceManagerEnabled ?? false;
  }

  get secretManagerEnabled() {
    return this.data?.secretManagerEnabled ?? false;
  }

  isBetaFeatureDisabled(feature: string): boolean {
    return this.data?.disabledBetaFeatures?.includes(feature) || false;
  }

  isFeatureEnabled(feature: string, serverSide = false): boolean {
    if (serverSide) {
      return this.data?.enabledFeatures.includes(feature) || false;
    }

    return this.enabledFeatures.includes(feature);
  }

  updateProductConfiguration(configuration: Readonly<Record<string, unknown>>): Promise<void> {
    return this.execute({ _tag: 'UpdateProduct', configuration });
  }

  save(configuration: Extract<ConfigurationCommand, { _tag: 'Configure' }>['configuration']): Promise<void> {
    return this.execute({ _tag: 'Configure', configuration });
  }

  bindDisplay(read: (() => ConfigurationResult | null) | undefined): void {
    this.readResult = read;
  }

  acceptStatus(updated: boolean): void {
    runInAction(() => {
      this.observation.reportChanged();

      if (updated) {
        this.onDataUpdate.execute(CachedResourceParamKey);
      }

      this.onDisplayChange.execute();
    });
  }

  acceptReset(): void {
    runInAction(() => {
      this.readResult = undefined;
      this.observation.reportChanged();
      this.onDataReset.execute();
      this.onDisplayChange.execute();
    });
  }

  acceptInvalidation(): void {
    runInAction(() => {
      this.observation.reportChanged();
      this.onDataOutdated.execute(CachedResourceParamKey);
      this.onDisplayChange.execute();
    });
  }

  private get result(): ConfigurationResult | null {
    this.observation.reportObserved();

    return this.readResult?.() ?? null;
  }

  private isResultOutdated(result: ConfigurationResult | null): boolean {
    return !result || result._tag === 'Initial' || result.waiting || Option.isNone(AsyncResult.value(result));
  }

  private async read(refresh: boolean): Promise<ServerConfig> {
    const session = this.configuration.capture();
    const value = await session.readSnapshot(refresh);
    session.assertActive();

    return this.toDisplay(value);
  }

  private async execute(command: ConfigurationCommand): Promise<void> {
    const outcome = await this.configuration.capture().execute(command);

    if (outcome._tag === 'RefreshFailed') {
      throw new ConfigurationSynchronizationFailed({ cause: outcome.error });
    }
  }

  private toDisplay(value: ConfigurationValue): ServerConfig {
    let display = this.rows.get(value);

    if (!display) {
      display = structuredClone(value) as unknown as ServerConfig;
      this.rows.set(value, display);
    }

    return display;
  }
}
