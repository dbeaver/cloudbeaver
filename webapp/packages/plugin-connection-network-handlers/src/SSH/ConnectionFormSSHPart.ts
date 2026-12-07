/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { FormPart, formValidationContext, type IFormState } from '@cloudbeaver/core-ui';

import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { DriverConfigurationType, type NetworkHandlerConfigInput, type NetworkHandlerDescriptor } from '@cloudbeaver/core-sdk';
import { ConnectionInfoResource, isConnectionInfoParamEqual } from '@cloudbeaver/core-connections';
import {
  getNetworkHandlerDefaultProperties,
  getSSHHandlerConfig,
  type NetworkHandlerCatalogAccess,
  prepareSSHHandlerConfig,
  SSH_DEFAULT_HANDLER_CONFIG,
  SSH_TUNNEL_ID,
  trimSSHConfig,
  validateSSHConfig,
  type INetworkHandlerConfig,
} from '@cloudbeaver/plugin-network-handlers';
import { toJS } from 'mobx';
import type { ConnectionFormOptionsPart, IConnectionFormState } from '@cloudbeaver/plugin-connections';

const getDefaultState = (): INetworkHandlerConfig => SSH_DEFAULT_HANDLER_CONFIG() as INetworkHandlerConfig;

export class ConnectionFormSSHPart extends FormPart<INetworkHandlerConfig, IConnectionFormState> {
  constructor(
    formState: IFormState<IConnectionFormState>,
    private readonly networkHandlerCatalog: NetworkHandlerCatalogAccess,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly optionsPart: ConnectionFormOptionsPart,
  ) {
    super(formState, getDefaultState());
  }

  override get isChanged(): boolean {
    // readonly mode enables if network profile is applied
    // we don't want to save changes or show closing state changed dialog in this case
    // probably in the future when we will supposed different network handlers for profiles we
    // may want to move this logic in FormPart level for all readonly parts
    return super.isChanged && !this.isReadOnly;
  }

  getConfig(): NetworkHandlerConfigInput {
    return getSSHHandlerConfig(this.state, this.initialState, this.optionsPart.state.sharedCredentials);
  }

  override isOutdated(): boolean {
    const key = this.optionsPart.connectionKey;

    return super.isOutdated() || this.networkHandlerCatalog.loader.isOutdated() || (!!key && this.connectionInfoResource.isOutdated(key));
  }

  override isLoaded(): boolean {
    const key = this.optionsPart.connectionKey;

    return super.isLoaded() && this.networkHandlerCatalog.loader.isLoaded() && (!key || this.connectionInfoResource.isLoaded(key));
  }

  protected override async loader(): Promise<void> {
    const key = this.optionsPart.connectionKey;
    const read = this.networkHandlerCatalog.capture();
    const [catalog, handlers] = await Promise.all([read.load(), key ? this.connectionInfoResource.readNetworkHandlers(key) : []]);
    read.assertCurrent();
    const currentKey = this.optionsPart.connectionKey;

    if (key !== currentKey && (!key || !currentKey || !isConnectionInfoParamEqual(key, currentKey))) {
      throw new Error('The original SSH connection form is no longer current');
    }

    const handler = catalog.find(row => row.id === SSH_TUNNEL_ID);

    if (!key) {
      const state = getDefaultState();
      this.copyInitialHandlerProperties(handler, state);
      this.setInitialState(state);

      return;
    }

    const sshHandler = handlers.find(h => h.id === SSH_TUNNEL_ID);

    const state = toJS(sshHandler ?? getDefaultState());
    this.copyInitialHandlerProperties(handler, state);
    this.setInitialState(state);
  }

  private copyInitialHandlerProperties(handlerDescriptor: NetworkHandlerDescriptor | undefined, state: INetworkHandlerConfig): void {
    state.properties = {
      ...(handlerDescriptor && getNetworkHandlerDefaultProperties(handlerDescriptor)),
      ...state.properties,
    };
  }

  protected override async saveChanges(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): Promise<void> {}

  protected override prepare(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): void | Promise<void> {
    const urlType = this.optionsPart.state.configurationType === DriverConfigurationType.Url;

    if (urlType) {
      return;
    }

    const config = prepareSSHHandlerConfig(this.state, this.initialState, this.optionsPart.state.sharedCredentials);

    if (this.state.enabled && !this.state.savePassword) {
      this.formState.state.requiredNetworkHandlersIds.push(this.state.id);
    } else if (!this.state.enabled) {
      this.formState.state.requiredNetworkHandlersIds = this.formState.state.requiredNetworkHandlersIds.filter(id => id !== this.state.id);
    }

    this.optionsPart.state.networkHandlersConfig!.push(config);
  }

  protected override format(): void {
    Object.assign(this.state, trimSSHConfig(this.state));
  }

  protected override validate(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): void | Promise<void> {
    const validation = contexts.getContext(formValidationContext);

    if (!this.isChanged || !this.state.enabled || this.isReadOnly) {
      return;
    }

    for (const error of validateSSHConfig(this.state, this.initialState)) {
      validation.error(error);
    }
  }
}
