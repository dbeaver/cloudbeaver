/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AuthProviderService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  type Connection,
  ConnectionAuthProperties,
  ConnectionInfoExternalNetworkHandlersService,
  ConnectionInfoResource,
  ConnectionsManagerService,
  createConnectionParam,
  type IConnectionInfoParams,
  type IRequireConnectionExecutorData,
} from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, type DialogResult, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { AuthenticationService } from '@cloudbeaver/plugin-authentication';
import { NetworkHandlerCatalogAccess } from '@cloudbeaver/plugin-network-handlers';

const DatabaseAuthDialog = importLazyComponent(() => import('./DatabaseAuthDialog/DatabaseAuthDialog.js').then(m => m.DatabaseAuthDialog));

@injectable(() => [
  ConnectionInfoResource,
  ConnectionAuthProperties,
  ConnectionInfoExternalNetworkHandlersService,
  CommonDialogService,
  AuthProviderService,
  UserInfoResource,
  ConnectionsManagerService,
  AuthenticationService,
  NetworkHandlerCatalogAccess,
])
export class ConnectionAuthService extends Bootstrap {
  private detachHandlers?: () => void;
  private readonly dialogs = new Set<Promise<DialogResult>>();

  constructor(
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly connectionAuthProperties: ConnectionAuthProperties,
    private readonly connectionInfoExternalNetworkHandlersService: ConnectionInfoExternalNetworkHandlersService,
    private readonly commonDialogService: CommonDialogService,
    private readonly authProviderService: AuthProviderService,
    private readonly userInfoResource: UserInfoResource,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly authenticationService: AuthenticationService,
    private readonly networkHandlerCatalog: NetworkHandlerCatalogAccess,
  ) {
    super();
  }

  override register(): void {
    if (this.detachHandlers) {
      return;
    }

    const { connectionExecutor, onDisconnect } = this.connectionsManagerService;
    const { onLogin, onLogout } = this.authenticationService;
    const isCurrent = () => this.detachHandlers === detach;
    const handler = (data: IRequireConnectionExecutorData, context: IExecutionContextProvider<IRequireConnectionExecutorData>) =>
      this.connectionDialog(data, context, isCurrent);

    const disconnect = (state: 'before' | 'after') => ({
      connections: this.connectionInfoResource.values.filter(connection => connection.connected).map(createConnectionParam),
      state,
    });

    const beforeLogin = (state: 'before' | 'after') => isCurrent() && state === 'before' && this.userInfoResource.isAnonymous();
    const beforeLogout = (state: 'before' | 'after') => isCurrent() && state === 'before';
    const detach = () => {
      connectionExecutor.removeHandler(handler);

      for (const [executor, filter] of [
        [onLogin, beforeLogin],
        [onLogout, beforeLogout],
      ] as const) {
        const index = executor.chain.findIndex(link => link.executor === onDisconnect && link.filter === filter);

        if (index !== -1) {
          executor.chain.splice(index, 1);
        }
      }
    };

    this.detachHandlers = detach;
    connectionExecutor.addHandler(handler);
    onLogin.before(onDisconnect, disconnect, beforeLogin);
    onLogout.before(onDisconnect, disconnect, beforeLogout);
  }

  protected override dispose(): void {
    const detach = this.detachHandlers;
    this.detachHandlers = undefined;
    detach?.();

    for (const dialog of this.dialogs) {
      this.commonDialogService.rejectDialog(dialog);
    }

    this.dialogs.clear();
  }

  private async connectionDialog(
    data: IRequireConnectionExecutorData,
    context: IExecutionContextProvider<IRequireConnectionExecutorData>,
    isCurrent: () => boolean,
  ): Promise<void> {
    if (!isCurrent()) {
      return;
    }

    const connection = context.getContext(this.connectionsManagerService.connectionContext);
    const newConnection = await this.auth(data.key, data.resetCredentials, isCurrent).catch(error => {
      if (isCurrent()) {
        throw error;
      }

      return null;
    });

    if (!isCurrent() || !newConnection?.connected) {
      return;
    }

    connection.connection = newConnection;
  }

  private async auth(key: IConnectionInfoParams, resetCredentials: boolean | undefined, isCurrent: () => boolean): Promise<Connection | null> {
    if (!this.connectionInfoResource.has(key)) {
      return null;
    }

    const connection = await this.connectionInfoResource.load(key);

    if (!isCurrent()) {
      return null;
    }

    const isConnectedInitially = connection?.connected;

    if (connection?.connected) {
      if (resetCredentials) {
        this.connectionInfoResource.close(key);
      } else {
        return connection;
      }
    }

    const connectionAuthProperties = await this.connectionAuthProperties.load(key);

    if (!isCurrent()) {
      return null;
    }

    if (connectionAuthProperties.requiredAuth) {
      const state = await this.authProviderService.requireProvider(connectionAuthProperties.requiredAuth);

      if (!isCurrent()) {
        return null;
      }

      if (!state) {
        return connection;
      }
    }

    const catalog = this.networkHandlerCatalog.capture();
    const [connectionNetworkHandlers, handlers] = await Promise.all([this.connectionInfoResource.readNetworkHandlers(key), catalog.load()]);

    if (!isCurrent()) {
      return null;
    }

    const externalHandlers = new Set(await this.connectionInfoExternalNetworkHandlersService.getProvidedHandlers(key));

    if (!isCurrent()) {
      return null;
    }

    catalog.assertCurrent();
    const networkHandlers = connectionNetworkHandlers
      .filter(handler => {
        const target = handlers.find(h => h.id === handler.id);

        if (target && target.properties.length === 0) {
          return false;
        }

        return !externalHandlers.has(handler.id) && handler.enabled && (!handler.savePassword || resetCredentials);
      })
      .map(handler => handler.id);

    if (connectionAuthProperties.authNeeded || (connectionAuthProperties.credentialsSaved && resetCredentials) || networkHandlers.length > 0) {
      const dialog = this.commonDialogService.open(DatabaseAuthDialog, {
        connection: key,
        networkHandlers,
        resetCredentials,
      });

      this.dialogs.add(dialog);

      if (!isCurrent()) {
        this.commonDialogService.rejectDialog(dialog);
      }

      const { status } = await dialog.finally(() => this.dialogs.delete(dialog));

      if (!isCurrent()) {
        return null;
      }

      if (resetCredentials && isConnectedInitially && status === DialogueStateResult.Rejected) {
        await this.connectionInfoResource.init(key);
      }
    } else {
      await this.connectionInfoResource.init({ projectId: key.projectId, connectionId: key.connectionId });
    }

    return isCurrent() ? this.connectionInfoResource.get(key)! : null;
  }
}
