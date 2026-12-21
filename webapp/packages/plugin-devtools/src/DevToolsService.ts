/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
/// <reference types="vite/client" />
import { AtomRef } from 'effect/reactivity';
import { createAtom, observable } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { StorageService } from '@cloudbeaver/core-storage';

interface IDevToolsSettings {
  enabled: boolean;
  override: boolean;
  distributed: boolean | null;
  configuration: boolean | null;
}

const DEVTOOLS = 'devtools';

@injectable(() => [ServerConfigResource, StorageService])
export class DevToolsService {
  get isEnabled(): boolean {
    return this.settings.enabled;
  }

  get isOverride(): boolean {
    return this.settings.override;
  }

  get isDistributed(): boolean {
    if (!this.isOverride) {
      return this.serverConfigResource.data?.distributed ?? false;
    }

    return this.settings.distributed ?? this.serverConfigResource.data?.distributed ?? false;
  }

  get isConfiguration(): boolean {
    if (!this.isOverride) {
      return this.serverConfigResource.data?.configurationMode ?? false;
    }

    return this.settings.configuration ?? this.serverConfigResource.data?.configurationMode ?? false;
  }

  private readonly state = AtomRef.make(getDefaultDevToolsSettings());
  private release?: () => Promise<void>;
  // Menu predicates still participate in the view's MobX tracking.
  private readonly menu = createAtom('DevTools menu');
  private get settings(): IDevToolsSettings {
    this.menu.reportObserved();
    return this.state.value;
  }

  constructor(
    private readonly serverConfigResource: ServerConfigResource,
    private readonly storageService: StorageService,
  ) {}

  register(): void {
    if (this.release) {
      return;
    }

    const incoming = observable.object(getDefaultDevToolsSettings());
    this.release = this.storageService.retainObservedSettings(
      DEVTOOLS,
      incoming,
      listener => this.state.subscribe(listener),
      getDefaultDevToolsSettings,
      undefined,
      {
        snapshot: () => this.state.value,
        onApplied: () => {
          this.state.set({ ...incoming });
          this.menu.reportChanged();
        },
      },
    );

    this.serverConfigResource.onDataUpdate.addHandler(this.syncSettingsOverride);
  }

  async [Symbol.asyncDispose](): Promise<void> {
    const release = this.release;

    if (!release) {
      return;
    }

    this.release = undefined;
    this.serverConfigResource.onDataUpdate.removeHandler(this.syncSettingsOverride);
    await release();
  }

  switch(): void {
    this.update({ enabled: !this.isEnabled });
  }
  setOverride(override: boolean): void {
    this.update({ override });
  }
  setDistributedMode(distributed: boolean): void {
    this.update({ distributed });
  }
  setConfigurationMode(configuration: boolean): void {
    this.update({ configuration });
  }

  private update(patch: Partial<IDevToolsSettings>): void {
    this.state.set({ ...this.state.value, ...patch });
    this.menu.reportChanged();
    this.syncSettingsOverride();
  }

  private readonly syncSettingsOverride = (): void => {
    if (this.isOverride && this.isEnabled) {
      const overrides: Parameters<ServerConfigResource['applyDisplayModeOverrides']>[0] = {};

      if (this.settings.distributed !== null) {
        overrides.distributed = this.settings.distributed;
      }

      if (this.settings.configuration !== null) {
        overrides.configurationMode = this.settings.configuration;
      }

      this.serverConfigResource.applyDisplayModeOverrides(overrides);
    }
  };
}

function getDefaultDevToolsSettings(): IDevToolsSettings {
  return {
    enabled: import.meta.env.DEV,
    override: false,
    distributed: null,
    configuration: null,
  };
}
