/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { FormPart, type IFormState } from '@cloudbeaver/core-ui';
import {
  type ConnectionInfoResource,
  createConnectionParam,
  type IConnectionInfoParams,
  isConnectionInfoParamEqual,
} from '@cloudbeaver/core-connections';

import type { IConnectionPreferencesFormState } from '../IConnectionPreferencesFormState.js';
import type { IConnectionPreferencesFormInfoState } from './IConnectionPreferencesFormInfoState.js';

function getInitialState(): IConnectionPreferencesFormInfoState {
  return {};
}

export class ConnectionPreferencesFormInfoPart extends FormPart<IConnectionPreferencesFormInfoState, IConnectionPreferencesFormState> {
  private hydrated?: { readonly key: IConnectionInfoParams; readonly isCurrent: () => boolean };
  private disposed = false;

  constructor(
    formState: IFormState<IConnectionPreferencesFormState>,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {
    super(formState, getInitialState());
  }

  private get key(): IConnectionInfoParams | undefined {
    const state = this.formState.state;
    return state ? createConnectionParam(state.projectId, state.connectionId) : undefined;
  }

  private hydratedFor(key: IConnectionInfoParams): boolean {
    return !!this.hydrated && isConnectionInfoParamEqual(this.hydrated.key, key) && this.hydrated.isCurrent();
  }

  override isOutdated(): boolean {
    const key = this.key;
    return super.isOutdated() || (!!key && !this.hydratedFor(key));
  }

  override isLoaded(): boolean {
    const key = this.key;
    return super.isLoaded() && (!key || this.hydratedFor(key));
  }

  protected override async loader(): Promise<void> {
    const key = this.key;

    if (!key) {
      this.hydrated = undefined;
      this.setInitialState(getInitialState());

      return;
    }

    const { value, isCurrent } = await this.connectionInfoResource.readConnectionSummary(key);
    const currentKey = this.key;

    if (this.disposed || !currentKey || !isConnectionInfoParamEqual(key, currentKey) || !isCurrent()) {
      throw new Error('The connection preferences hydration was superseded');
    }

    this.hydrated = { key, isCurrent };
    this.setInitialState(value);
  }

  protected override async saveChanges(): Promise<void> {}

  override dispose(): void {
    this.disposed = true;
    super.dispose();
  }
}
