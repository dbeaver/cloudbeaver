/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { type NavigatorViewSettings, DEFAULT_NAVIGATOR_VIEW_SETTINGS } from '@cloudbeaver/core-root';
import { type ConnectionNavigatorSettings, isConnectionInfoParamEqual } from '@cloudbeaver/core-connections';
import type { NavigatorDefaultsBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/NavigatorDefaultsBootstrap.js';
import { FormPart, type IFormState } from '@cloudbeaver/core-ui';
import type { ConnectionFormOptionsPart, IConnectionFormState } from '@cloudbeaver/plugin-connections';

import type { ConnectionViewService } from './ConnectionViewService.js';

export type ConnectionViewPartState = Required<Omit<NavigatorViewSettings, 'userSettings'>>;

function defaultStateGetter(): ConnectionViewPartState {
  return { ...DEFAULT_NAVIGATOR_VIEW_SETTINGS };
}

export class ConnectionViewPart extends FormPart<ConnectionViewPartState, IConnectionFormState> {
  constructor(
    formState: IFormState<IConnectionFormState>,
    private readonly optionsPart: ConnectionFormOptionsPart,
    private readonly connectionViewService: ConnectionViewService,
    private readonly connectionNavigatorSettings: ConnectionNavigatorSettings,
    private readonly navigatorDefaults: NavigatorDefaultsBootstrap,
  ) {
    super(formState, defaultStateGetter());
  }

  override isOutdated(): boolean {
    if (!this.optionsPart.connectionKey) {
      return super.isOutdated() || this.navigatorDefaults.isOutdated();
    }

    return super.isOutdated() || this.connectionNavigatorSettings.isOutdated(this.optionsPart.connectionKey);
  }

  override isLoaded(): boolean {
    const key = this.optionsPart.connectionKey;

    return super.isLoaded() && (key ? this.connectionNavigatorSettings.isLoaded(key) : this.navigatorDefaults.isLoaded());
  }

  protected override async loader(): Promise<void> {
    const key = this.optionsPart.connectionKey;

    if (!key) {
      const defaults = await this.navigatorDefaults.readDefaults();

      if (!this.optionsPart.connectionKey) {
        this.setInitialState(defaults ? { ...defaults } : defaultStateGetter());
      }

      return;
    }

    const settings = await this.connectionNavigatorSettings.load(key);
    const current = this.optionsPart.connectionKey;

    if (current && isConnectionInfoParamEqual(key, current)) {
      this.setInitialState({ ...settings.defaultNavigatorSettings });
    }
  }

  protected override async saveChanges(): Promise<void> {
    if (!this.optionsPart.connectionKey) {
      return;
    }

    await this.connectionViewService.changeConnectionView(this.optionsPart.connectionKey, {
      ...this.state,
      userSettings: false,
    });
  }
}
