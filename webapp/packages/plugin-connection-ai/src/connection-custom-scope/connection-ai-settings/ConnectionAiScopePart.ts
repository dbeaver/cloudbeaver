/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2019-2026 DBeaver Corp
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { AiDatabaseScope } from '@cloudbeaver/core-sdk';
import { FormPart, formSubmitContext, formValidationContext, type IFormState } from '@cloudbeaver/core-ui';
import type { ConnectionInfoAiResource } from '../../ConnectionInfoAiResource.js';
import { ConnectionInfoResource, isConnectionInfoParamEqual, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import type { ConnectionFormOptionsPart, IConnectionFormState } from '@cloudbeaver/plugin-connections';

export class ConnectionAiScopePart extends FormPart<{ scope: AiDatabaseScope; customObjectIds: string[] }, IConnectionFormState> {
  private binding?: { key: IConnectionInfoParams; current: () => boolean };
  private disposed = false;

  private get isCurrentEdit(): boolean {
    return this.binding?.current() === true && !this.formState.isReadOnly && !this.isReadOnly;
  }

  captureScopeDraft(): { selectedIds: string[]; isCurrent: () => boolean } {
    const { scope, customObjectIds } = this.state;
    const previous = [...customObjectIds];

    return {
      selectedIds: scope === AiDatabaseScope.Custom ? previous : [],
      isCurrent: () =>
        this.isCurrentEdit &&
        this.state.scope === scope &&
        this.state.customObjectIds.length === previous.length &&
        this.state.customObjectIds.every((id, index) => id === previous[index]),
    };
  }

  constructor(
    formState: IFormState<IConnectionFormState>,
    private readonly optionsPart: ConnectionFormOptionsPart,
    private readonly connectionInfoAiResource: ConnectionInfoAiResource,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {
    super(formState, { scope: AiDatabaseScope.CurrentDatasource, customObjectIds: [] });
  }

  override isOutdated(): boolean {
    const key = this.optionsPart.connectionKey;

    if (super.isOutdated()) {
      return true;
    }

    if (key) {
      const access = this.connectionInfoAiResource.capture(key);

      if (!this.binding?.current() || !access?.settings.current) {
        return true;
      }

      if (this.connectionInfoResource.isConnected(key)) {
        return !access.scope.current;
      }
    }

    return false;
  }

  override isLoaded(): boolean {
    const key = this.optionsPart.connectionKey;

    if (!super.isLoaded()) {
      return false;
    }

    if (key) {
      if (this.formState.savingPromise) {
        return this.binding?.current() === true;
      }

      const access = this.connectionInfoAiResource.capture(key);

      if (!this.binding?.current() || !access?.settings.current) {
        return false;
      }

      if (this.connectionInfoResource.isConnected(key)) {
        return !!access.scope.current;
      }
    }

    return true;
  }

  protected override async loader(): Promise<void> {
    const key = this.optionsPart.connectionKey;
    let scope = AiDatabaseScope.CurrentDatasource;
    const previous = this.binding;
    let customObjectIds = previous?.current() ? this.initialState.customObjectIds : [];

    if (key) {
      const access = this.connectionInfoAiResource.require(key);
      const current = () => {
        const target = this.optionsPart.connectionKey;
        return access.current() && !this.disposed && !this.formState.isCancelled && !!target && isConnectionInfoParamEqual(target, key);
      };

      const settings = await access.loadSettings();
      scope = settings.value.scope ?? AiDatabaseScope.CurrentDatasource;
      const selection = this.connectionInfoResource.isConnected(key) ? await access.loadScope() : undefined;

      if (!current() || !settings.isCurrent() || (selection && !selection.isCurrent())) {
        throw new Error('The connection AI scope edit is no longer current');
      }

      if (selection) {
        customObjectIds = [...(selection.value.customObjectIds ?? [])].sort();
      }

      this.binding = { key, current };
    } else {
      this.binding = undefined;
    }

    if (previous && !previous.current()) {
      this.reset();
    }

    this.setInitialState({ scope, customObjectIds });
  }

  protected override validate(data: IFormState<IConnectionFormState>, contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>): void {
    const key = this.optionsPart.connectionKey;

    if (key && this.isChanged && !this.connectionInfoResource.isConnected(key)) {
      contexts.getContext(formValidationContext).error('plugin_ai_scope_connect_before_save');
    }
  }

  protected override async saveChanges(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): Promise<void> {
    const binding = this.binding;

    if (!binding || !this.isChanged || contexts.getContext(formSubmitContext).type === 'test') {
      return;
    }

    await this.connectionInfoAiResource.require(binding.key).save(
      {
        scope: this.state.scope,
        customObjectIds: this.state.customObjectIds,
      },
      () => binding === this.binding && this.isCurrentEdit,
    );
  }

  override dispose(): void {
    this.disposed = true;
  }
}
