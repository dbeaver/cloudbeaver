/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AuthProviderService } from '@cloudbeaver/core-authentication';
import { activeUserSnapshot } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  type Connection,
  cachedConnection,
  captureConnectionAdmission,
  closeDatabaseConnection,
  connectedConnectionKeys,
  connectionAuthPropertiesQuery,
  connectionNetworkHandlers,
  ConnectionInfoExternalNetworkHandlersService,
  ConnectionsManagerService,
  initializeDatabaseConnection,
  readConnectionEvidence,
  type IConnectionInfoParams,
  type IRequireConnectionExecutorData,
} from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { CommonDialogService, type DialogResult, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import { AuthenticationService } from '@cloudbeaver/plugin-authentication';
import { NetworkHandlerCatalogAccess } from '@cloudbeaver/plugin-network-handlers';

import { retainConnectionDialogHandler } from './retainConnectionDialogHandler.js';

const DatabaseAuthDialog = importLazyComponent(() => import('./DatabaseAuthDialog/DatabaseAuthDialog.js').then(m => m.DatabaseAuthDialog));

export const requestDatabaseConnection = Atom.make<((key: IConnectionInfoParams) => Promise<Connection | null>) | null>(null).pipe(Atom.keepAlive);

@injectable(() => [
  EffectCompatibilityBootstrap,
  ConnectionInfoExternalNetworkHandlersService,
  CommonDialogService,
  AuthProviderService,
  ConnectionsManagerService,
  AuthenticationService,
  NetworkHandlerCatalogAccess,
])
export class ConnectionAuthService extends Bootstrap {
  private detachHandlers?: () => void;
  private readonly dialogs = new Set<Promise<DialogResult>>();

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connectionInfoExternalNetworkHandlersService: ConnectionInfoExternalNetworkHandlersService,
    private readonly commonDialogService: CommonDialogService,
    private readonly authProviderService: AuthProviderService,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly authenticationService: AuthenticationService,
    private readonly networkHandlerCatalog: NetworkHandlerCatalogAccess,
  ) {
    super();
  }

  override register(): void {
    this.registerWithApplicationRegistration();
  }

  registerWithApplicationRegistration(registration?: ApplicationRegistration): void {
    if (this.detachHandlers) {
      return;
    }

    const { connectionExecutor, onDisconnect } = this.connectionsManagerService;
    const isCurrent = () => this.detachHandlers === detach;

    const disconnect = (state: 'before' | 'after') => ({
      connections: connectedConnectionKeys(this.effects.applicationIfInitialized?.current),
      state,
    });

    const beforeLogin = (state: 'before' | 'after') => {
      const session = this.effects.applicationIfInitialized?.current;
      return isCurrent() && state === 'before' && !!session?.active && session.registry.get(activeUserSnapshot).user?.isAnonymous === true;
    };

    const beforeLogout = (state: 'before' | 'after') => isCurrent() && state === 'before';
    let detachDialog = () => {};
    let detachLinks = () => {};
    let detachSession = () => {};
    const detach = () => {
      detachSession();
      detachDialog();
      detachLinks();
    };

    this.detachHandlers = detach;
    detachDialog = retainConnectionDialogHandler(
      connectionExecutor,
      (data, context, isAttached) => this.connectionDialog(data, context, () => isAttached() && isCurrent()),
      registration,
    );

    detachLinks = this.authenticationService.retainBeforeAuthentication({ target: onDisconnect, map: disconnect, beforeLogin, beforeLogout });
    const application = this.effects.application;
    detachSession = application.registry.subscribe(
      application.session,
      result => {
        if (result._tag !== 'Success' || !result.value.active) {
          return;
        }

        const session = result.value;
        const request = (key: IConnectionInfoParams) =>
          isCurrent() && session.active && application.current === session
            ? this.connectionsManagerService.requireConnection(key)
            : Promise.resolve(null);

        session.registerIngress(
          Effect.acquireRelease(
            Effect.sync(() => session.registry.set(requestDatabaseConnection, request)),
            () =>
              Effect.sync(() => {
                if (session.registry.get(requestDatabaseConnection) === request) {
                  session.registry.set(requestDatabaseConnection, null);
                }
              }),
          ),
        );
      },
      { immediate: true },
    );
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
    attached: () => boolean,
  ): Promise<void> {
    const session = data.admission?.session ?? this.effects.applicationIfInitialized?.current;
    const key = { projectId: data.key.projectId, connectionId: data.key.connectionId };

    if (!attached() || !session?.active || !cachedConnection(session, key)) {
      return;
    }

    const admission = data.admission ?? captureConnectionAdmission(session, key);
    const isCurrent = () => attached() && admission.current();

    if (!isCurrent()) {
      return;
    }

    const connection = context.getContext(this.connectionsManagerService.connectionContext);
    const newConnection = await this.auth(session, key, data.resetCredentials, isCurrent).catch(error => {
      if (isCurrent()) {
        throw error;
      }

      return null;
    });

    if (!isCurrent() || !newConnection?.connected || cachedConnection(session, key) !== newConnection) {
      return;
    }

    connection.connection = newConnection;
  }

  private async auth(
    session: EffectSession,
    key: IConnectionInfoParams,
    resetCredentials: boolean | undefined,
    isCurrent: () => boolean,
  ): Promise<Connection | null> {
    const evidence = await Effect.runPromise(readConnectionEvidence(session, key));
    const { connection } = evidence;

    if (!isCurrent() || !evidence.isCurrent()) {
      return null;
    }

    const isConnectedInitially = connection?.connected;

    if (connection?.connected) {
      if (resetCredentials) {
        await Effect.runPromise(closeDatabaseConnection(session, key));

        if (!isCurrent()) {
          return null;
        }
      } else {
        return connection;
      }
    }

    const connectionAuthProperties = await Effect.runPromise(connectionAuthPropertiesQuery.read(session, key));

    if (!isCurrent() || !connectionAuthProperties) {
      return null;
    }

    if (connectionAuthProperties.requiredAuth) {
      const state = await this.authProviderService.requireProvider(connectionAuthProperties.requiredAuth, undefined, isCurrent);

      if (!isCurrent()) {
        return null;
      }

      if (!state) {
        return cachedConnection(session, key) ?? null;
      }
    }

    const catalog = this.networkHandlerCatalog.capture();
    const [configuredHandlers, handlers] = await Promise.all([Effect.runPromise(connectionNetworkHandlers.read(session, key)), catalog.load()]);

    if (!isCurrent()) {
      return null;
    }

    const externalHandlers = new Set(await this.connectionInfoExternalNetworkHandlersService.getProvidedHandlers(key));

    if (!isCurrent()) {
      return null;
    }

    catalog.assertCurrent();
    const networkHandlers = configuredHandlers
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
      const detach = session.subscribeRetirement(() => this.commonDialogService.rejectDialog(dialog));

      if (!isCurrent()) {
        this.commonDialogService.rejectDialog(dialog);
      }

      const { status } = await dialog.finally(() => {
        detach();
        this.dialogs.delete(dialog);
      });

      if (!isCurrent()) {
        return null;
      }

      if (resetCredentials && isConnectedInitially && status === DialogueStateResult.Rejected) {
        await Effect.runPromise(initializeDatabaseConnection(session, key));
      }
    } else {
      await Effect.runPromise(initializeDatabaseConnection(session, key));
    }

    return isCurrent() ? (cachedConnection(session, key) ?? null) : null;
  }
}
