/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action, makeObservable, observable } from 'mobx';
import { createElement } from 'react';

import type { UserInfoResource } from '@cloudbeaver/core-authentication';
import { ConfirmationDialog, importLazyComponent } from '@cloudbeaver/core-blocks';
import type { ConnectionInfoResource, ConnectionsManagerService, IConnectionInfoParams } from '@cloudbeaver/core-connections';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';
import { executorHandlerFilter, ExecutorInterrupter, type IExecutorHandler } from '@cloudbeaver/core-executor';
import type { ResourceKey, ResourceKeySimple } from '@cloudbeaver/core-resource';
import type { ConnectionConfig } from '@cloudbeaver/core-sdk';
import { FormMode, type OptionsPanelService, type OptionsPanelCloseEventData } from '@cloudbeaver/core-ui';
import type { AuthenticationService } from '@cloudbeaver/plugin-authentication';

import { ConnectionFormState } from '../ConnectionForm/ConnectionFormState.js';
import type { ConnectionFormService } from '../ConnectionForm/ConnectionFormService.js';
import type { IConnectionFormState } from '../ConnectionForm/IConnectionFormState.js';
import { getConnectionFormOptionsPart } from '../ConnectionForm/Options/getConnectionFormOptionsPart.js';

const PublicConnectionForm = importLazyComponent(() => import('./PublicConnectionForm.js').then(m => m.PublicConnectionForm));

type CreateConnectionFormState = (config: IConnectionFormState) => ConnectionFormState;
type FormServices = [
  connectionInfoResource: ConnectionInfoResource,
  connectionsManagerService: ConnectionsManagerService,
  userInfoResource: UserInfoResource,
  authenticationService: AuthenticationService,
];

type PublicFormInputs =
  | [createFormState: CreateConnectionFormState, ...FormServices]
  | [serviceProvider: IServiceProvider, connectionFormService: ConnectionFormService, ...FormServices];

function resolveFormInputs(inputs: PublicFormInputs): [CreateConnectionFormState, ...FormServices] {
  if (inputs.length === 5) {
    return inputs;
  }

  const [provider, formService, ...services] = inputs;

  return [config => new ConnectionFormState(provider, formService, config), ...services];
}

export class PublicConnectionFormService {
  formState: ConnectionFormState | null;

  private readonly panel = () => createElement(PublicConnectionForm, { publicConnectionFormService: this });
  private readonly formGetter = () => this.panel;
  private readonly createFormState: CreateConnectionFormState;
  private readonly connectionInfoResource: ConnectionInfoResource;
  private readonly connectionsManagerService: ConnectionsManagerService;
  private readonly userInfoResource: UserInfoResource;
  private readonly authenticationService: AuthenticationService;

  constructor(
    private readonly commonDialogService: CommonDialogService,
    private readonly notificationService: NotificationService,
    private readonly optionsPanelService: OptionsPanelService,
    ...formInputs: PublicFormInputs
  ) {
    [this.createFormState, this.connectionInfoResource, this.connectionsManagerService, this.userInfoResource, this.authenticationService] =
      resolveFormInputs(formInputs);

    this.formState = null;
    this.optionsPanelService.closeTask.addHandler(this.closeHandler);
    this.connectionInfoResource.onDataUpdate.addPostHandler(this.closeRemoved);
    this.connectionInfoResource.onItemDelete.addPostHandler(this.closeDeleted);

    this.authenticationService.onLogin.addHandler(
      executorHandlerFilter(
        () => !!this.formState && this.optionsPanelService.isOpen(this.formGetter),
        async (event, context) => {
          if (event === 'before' && this.userInfoResource.isAnonymous()) {
            const confirmed = await this.showUnsavedChangesDialog();

            if (!confirmed) {
              ExecutorInterrupter.interrupt(context);
            }
          }
        },
      ),
    );

    makeObservable(this, {
      formState: observable.shallow,
      change: action,
      open: action,
      close: action,
    });
  }

  async change(projectId: string, config: ConnectionConfig, availableDrivers?: string[]): Promise<void> {
    this.formState?.dispose();

    const formState = this.createFormState({
      projectId,
      availableDrivers: availableDrivers ?? [],
      type: 'public',
      requiredNetworkHandlersIds: [],
      connectionId: config.connectionId,
    }).setMode(config.connectionId ? FormMode.Edit : FormMode.Create);

    const optionsPart = getConnectionFormOptionsPart(formState);

    if (config.driverId) {
      await optionsPart.setDriverId(config.driverId);
    }

    await optionsPart.load();

    Object.assign(optionsPart.state, config);

    formState.disposeTask.addHandler(this.close.bind(this, true));
    this.formState = formState;
  }

  async open(projectId: string, config: ConnectionConfig, availableDrivers?: string[]): Promise<boolean> {
    const state = await this.optionsPanelService.open(this.formGetter);

    if (state) {
      this.change(projectId, config, availableDrivers);
    }

    return state;
  }

  async close(saved?: boolean): Promise<void> {
    if (!this.formState) {
      return;
    }

    if (saved) {
      this.clearFormState();
    }

    await this.optionsPanelService.close();
  }

  async save(): Promise<void> {
    const key = this.optionsPart?.connectionKey;

    if (key && this.connectionInfoResource.isConnected(key)) {
      await this.tryReconnect(key);
    }
  }

  private get optionsPart() {
    return this.formState ? getConnectionFormOptionsPart(this.formState) : null;
  }

  private readonly closeRemoved: IExecutorHandler<ResourceKey<IConnectionInfoParams>> = (data, contexts) => {
    if (!this.formState || !this.optionsPart?.connectionKey) {
      return;
    }

    if (!this.connectionInfoResource.has(this.optionsPart.connectionKey)) {
      this.close(true);
    }
  };

  private readonly closeDeleted: IExecutorHandler<ResourceKeySimple<IConnectionInfoParams>> = (data, contexts) => {
    if (!this.formState || !this.optionsPart?.connectionKey) {
      return;
    }

    if (this.connectionInfoResource.isIntersect(data, this.optionsPart.connectionKey)) {
      this.close(true);
    }
  };

  private readonly closeHandler: IExecutorHandler<OptionsPanelCloseEventData> = async (data, contexts) => {
    if (data === 'before') {
      const confirmed = await this.showUnsavedChangesDialog();

      if (!confirmed) {
        ExecutorInterrupter.interrupt(contexts);
        return;
      }

      this.clearFormState();
    }
  };

  private async showUnsavedChangesDialog(): Promise<boolean> {
    if (
      !this.formState ||
      !this.optionsPanelService.isOpen(this.formGetter) ||
      (this.optionsPart?.connectionKey && !this.connectionInfoResource.has(this.optionsPart.connectionKey))
    ) {
      return true;
    }

    if (!this.formState.isChanged) {
      return true;
    }

    const { status } = await this.commonDialogService.open(ConfirmationDialog, {
      title: 'ui_discard_changes',
      message: 'ui_discard_changes_message',
      confirmActionText: 'ui_discard',
      cancelActionText: 'ui_keep_editing',
    });

    return status !== DialogueStateResult.Rejected;
  }

  private async tryReconnect(connectionKey: IConnectionInfoParams) {
    const { status } = await this.commonDialogService.open(ConfirmationDialog, {
      title: 'plugin_connections_connection_edit_reconnect_title',
      message: 'plugin_connections_connection_edit_reconnect_message',
      confirmActionText: 'ui_reconnect',
    });

    if (status === DialogueStateResult.Rejected) {
      return;
    }

    try {
      await this.connectionsManagerService.closeConnectionAsync(connectionKey);
      await this.connectionsManagerService.requireConnection(connectionKey);
    } catch (exception: any) {
      this.notificationService.logException(exception, 'plugin_connections_connection_edit_reconnect_failed');
    }
  }

  private clearFormState() {
    this.formState?.dispose();
    this.formState = null;
  }
}
