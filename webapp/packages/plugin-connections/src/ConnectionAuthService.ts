/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { AuthProviderService, UserInfoResource } from '@cloudbeaver/core-authentication';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  type Connection,
  ConnectionInfoAuthPropertiesResource,
  ConnectionInfoExternalNetworkHandlersService,
  type ConnectionInfoNetworkHandlers,
  ConnectionInfoNetworkHandlersResource,
  ConnectionInfoResource,
  ConnectionsManagerService,
  createConnectionParam,
  type IConnectionInfoParams,
  type IRequireConnectionExecutorData,
} from '@cloudbeaver/core-connections';
import { CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import type { NetworkHandlerDescriptor } from '@cloudbeaver/core-sdk';
import { AuthenticationService } from '@cloudbeaver/plugin-authentication';
import { NetworkHandlerResource } from '@cloudbeaver/plugin-network-handlers';

const DatabaseAuthDialog = importLazyComponent(() => import('./DatabaseAuthDialog/DatabaseAuthDialog.js').then(m => m.DatabaseAuthDialog));

export class ConnectionAuthService {
  private readonly connectionInfoResource = inject(ConnectionInfoResource);
  private readonly connectionInfoNetworkHandlersResource = inject(ConnectionInfoNetworkHandlersResource);
  private readonly connectionInfoAuthPropertiesResource = inject(ConnectionInfoAuthPropertiesResource);
  private readonly connectionInfoExternalNetworkHandlersService = inject(ConnectionInfoExternalNetworkHandlersService);
  private readonly commonDialogService = inject(CommonDialogService);
  private readonly authProviderService = inject(AuthProviderService);
  private readonly connectionsManagerService = inject(ConnectionsManagerService);
  private readonly authenticationService = inject(AuthenticationService);
  private readonly networkHandlerResource = inject(NetworkHandlerResource);

  constructor() {
    const connectionInfoResource = this.connectionInfoResource;
    const userInfoResource = inject(UserInfoResource);
    const connectionsManagerService = this.connectionsManagerService;

    connectionsManagerService.connectionExecutor.addHandler(this.connectionDialog.bind(this));
    this.authenticationService.onLogin.before(
      connectionsManagerService.onDisconnect,
      state => ({
        connections: connectionInfoResource.values.filter(connection => connection.connected).map(createConnectionParam),
        state,
      }),
      state => state === 'before' && userInfoResource.isAnonymous(),
    );

    this.authenticationService.onLogout.before(
      connectionsManagerService.onDisconnect,
      state => ({
        connections: connectionInfoResource.values.filter(connection => connection.connected).map(createConnectionParam),
        state,
      }),
      state => state === 'before',
    );
  }

  private async connectionDialog(data: IRequireConnectionExecutorData, context: IExecutionContextProvider<IRequireConnectionExecutorData | null>) {
    const connection = context.getContext(this.connectionsManagerService.connectionContext);

    const newConnection = await this.auth(data.key, data.resetCredentials);

    if (!newConnection?.connected) {
      return;
    }

    connection.connection = newConnection;
  }

  private async auth(key: IConnectionInfoParams, resetCredentials?: boolean): Promise<Connection | null> {
    if (!this.connectionInfoResource.has(key)) {
      return null;
    }

    let connectionNetworkHandlers: ConnectionInfoNetworkHandlers | null = null;
    let handlers: NetworkHandlerDescriptor[] = [];
    let connection = await this.connectionInfoResource.load(key);
    const isConnectedInitially = connection?.connected;

    if (connection?.connected) {
      if (resetCredentials) {
        this.connectionInfoResource.close(key);
      } else {
        return connection;
      }
    }

    const connectionAuthProperties = await this.connectionInfoAuthPropertiesResource.load(key);

    if (connectionAuthProperties.requiredAuth) {
      const state = await this.authProviderService.requireProvider(connectionAuthProperties.requiredAuth);

      if (!state) {
        return connection;
      }
    }

    [connectionNetworkHandlers, connection, handlers] = await Promise.all([
      this.connectionInfoNetworkHandlersResource.load(key),
      this.connectionInfoResource.load(key),
      this.networkHandlerResource.load(CachedMapAllKey),
    ]);

    const externalHandlers = new Set(await this.connectionInfoExternalNetworkHandlersService.getProvidedHandlers(key));
    const networkHandlers = connectionNetworkHandlers
      .networkHandlersConfig!.filter(handler => {
        const target = handlers.find(h => h.id === handler.id);

        if (target && target.properties.length === 0) {
          return false;
        }

        return !externalHandlers.has(handler.id) && handler.enabled && (!handler.savePassword || resetCredentials);
      })
      .map(handler => handler.id);

    if (connectionAuthProperties.authNeeded || (connectionAuthProperties.credentialsSaved && resetCredentials) || networkHandlers.length > 0) {
      const { status } = await this.commonDialogService.open(DatabaseAuthDialog, {
        connection: key,
        networkHandlers,
        resetCredentials,
      });

      if (resetCredentials && isConnectedInitially && status === DialogueStateResult.Rejected) {
        await this.connectionInfoResource.init(key);
      }
    } else {
      await this.connectionInfoResource.init({ projectId: key.projectId, connectionId: key.connectionId });
    }

    return this.connectionInfoResource.get(key)!;
  }
}
