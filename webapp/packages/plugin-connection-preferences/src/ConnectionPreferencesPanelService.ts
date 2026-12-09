/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action, makeObservable, observable } from 'mobx';

import { FormMode, type OptionsPanelService } from '@cloudbeaver/core-ui';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';

import type { ConnectionPreferencesFormState } from './ConnectionPreferencesForm/ConnectionPreferencesFormState.js';
import type { IConnectionPreferencesFormState } from './ConnectionPreferencesForm/IConnectionPreferencesFormState.js';

const ConnectionPreferencesPanel = importLazyComponent(() => import('./ConnectionPreferencesPanel.js').then(m => m.ConnectionPreferencesPanel));

const formGetter = () => ConnectionPreferencesPanel;

export class ConnectionPreferencesPanelService {
  formState: ConnectionPreferencesFormState | null;

  constructor(
    private readonly optionsPanelService: OptionsPanelService,
    private readonly createFormState: (config: IConnectionPreferencesFormState) => ConnectionPreferencesFormState,
  ) {
    this.formState = null;

    makeObservable(this, {
      formState: observable.shallow,
      open: action,
      close: action,
    });
  }

  async open(connectionKey: IConnectionInfoParams): Promise<boolean> {
    const opened = await this.optionsPanelService.open(formGetter);

    if (opened) {
      this.formState?.dispose();
      this.formState = this.createFormState({
        projectId: connectionKey.projectId,
        connectionId: connectionKey.connectionId,
      }).setMode(FormMode.Edit);
    }

    return opened;
  }

  async close(): Promise<void> {
    await this.optionsPanelService.close();

    this.formState?.dispose();
    this.formState = null;
  }

  async release(): Promise<void> {
    const form = this.formState;
    this.formState = null;
    await form?.dispose();
  }
}
