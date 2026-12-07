/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { FormPart, formSubmitContext, type IFormState } from '@cloudbeaver/core-ui';
import type { ConnectionFormOptionsPart, IConnectionFormState } from '@cloudbeaver/plugin-connections';
import type { ConnectionInfoAiResource } from '../ConnectionInfoAiResource.js';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { AiDataSourceSettingsInput } from '@cloudbeaver/core-sdk';
import { isConnectionInfoParamEqual, type IConnectionInfoParams } from '@cloudbeaver/core-connections';

type ConnectionAiPartState = Pick<AiDataSourceSettingsInput, 'metaTransferConfirmed'>;

function defaultStateGetter(): ConnectionAiPartState {
  return {
    metaTransferConfirmed: false,
  };
}

export class ConnectionAiPart extends FormPart<ConnectionAiPartState, IConnectionFormState> {
  private binding?: { key: IConnectionInfoParams; current: () => boolean };
  private disposed = false;

  constructor(
    formState: IFormState<IConnectionFormState>,
    private readonly connectionInfoAiResource: ConnectionInfoAiResource,
    private readonly optionsPart: ConnectionFormOptionsPart,
  ) {
    super(formState, defaultStateGetter());
  }

  override isOutdated(): boolean {
    if (!this.optionsPart.connectionKey) {
      return false;
    }

    return !this.binding?.current() || this.connectionInfoAiResource.isOutdated(this.optionsPart.connectionKey);
  }

  override isLoaded(): boolean {
    const key = this.optionsPart.connectionKey;
    return (
      super.isLoaded() &&
      (!key || (this.binding?.current() === true && (!!this.formState.savingPromise || this.connectionInfoAiResource.isLoaded(key))))
    );
  }

  protected override async loader(): Promise<void> {
    const key = this.optionsPart.connectionKey;

    if (!key) {
      if (this.binding) {
        this.reset();
        this.binding = undefined;
      }

      this.setInitialState(defaultStateGetter());

      return;
    }

    const access = this.connectionInfoAiResource.require(key);
    const current = () => {
      const target = this.optionsPart.connectionKey;
      return access.current() && !this.disposed && !this.formState.isCancelled && !!target && isConnectionInfoParamEqual(target, key);
    };

    const settings = await access.loadSettings();

    if (!current() || !settings.isCurrent()) {
      throw new Error('The connection AI edit is no longer current');
    }

    if (this.binding && !this.binding.current()) {
      this.reset();
    }

    this.binding = { key, current };

    this.setInitialState({
      metaTransferConfirmed: settings.value.metaTransferConfirmed,
    });
  }

  protected override async saveChanges(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): Promise<void> {
    const submitInfo = contexts.getContext(formSubmitContext);

    const binding = this.binding;

    if (submitInfo.type === 'test' || !binding || !this.isChanged) {
      return;
    }

    await this.connectionInfoAiResource.require(binding.key).save(
      {
        metaTransferConfirmed: this.state.metaTransferConfirmed ?? false,
      },
      () => binding.current() && !this.formState.isReadOnly && !this.isReadOnly,
    );
  }

  override dispose(): void {
    this.disposed = true;
  }
}
