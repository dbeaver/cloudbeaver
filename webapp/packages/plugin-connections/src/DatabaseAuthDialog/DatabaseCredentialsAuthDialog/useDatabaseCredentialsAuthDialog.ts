/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable, runInAction, toJS } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import {
  type ConnectionInfoAuthProperties,
  connectionAuthPropertiesQuery,
  connectionNetworkHandlers,
  readConnectionEvidence,
  initializeDatabaseConnection,
  cachedConnection,
  captureConnectionAdmission,
  type ConnectionInitConfig,
  type DBDriver,
  driverCatalogState,
  isConnectionInfoParamEqual,
  toCompatibleDriver,
  type IConnectionInfoParams,
  USER_NAME_PROPERTY_ID,
} from '@cloudbeaver/core-connections';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { Effect } from 'effect';
import { useLayoutEffect, useRef } from 'react';
import { NetworkHandlerAuthType } from '@cloudbeaver/core-sdk';
import type { ILoadableState } from '@cloudbeaver/core-utils';

import type { IConnectionAuthenticationConfig } from '../../ConnectionAuthentication/IConnectionAuthenticationConfig.js';

interface IState extends ILoadableState {
  readonly authModelId: string | null;
  driver: DBDriver | null;
  connectionAuthProperties: ConnectionInfoAuthProperties | null;
  config: IConnectionAuthenticationConfig;
  authenticating: boolean;
  loading: boolean;
  loaded: boolean;
  exception: Error | null;
  authException: Error | null;
  load: () => Promise<void>;
  login: () => Promise<void>;
  getConfig: () => ConnectionInitConfig;
}

export function useDatabaseCredentialsAuthDialog(
  key: IConnectionInfoParams,
  networkHandlers: string[],
  resetCredentials?: boolean,
  onInit?: () => void,
): IState {
  const session = useEffectSession();
  const owner = useRef(0);
  const state: IState = useObservableRef(
    () => ({
      get authModelId() {
        if (!this.connectionAuthProperties?.authNeeded && !this.resetCredentials) {
          return null;
        }

        return this.connectionAuthProperties?.authModel || this.driver?.defaultAuthModel || null;
      },
      connectionAuthProperties: null as ConnectionInfoAuthProperties | null,
      driver: null as DBDriver | null,
      authenticating: false,
      loading: false,
      loaded: false,
      exception: null,
      authException: null,
      config: {
        credentials: {},
        networkHandlersConfig: [],
        saveCredentials: false,
      } as IConnectionAuthenticationConfig,
      async load() {
        const session = this.session;

        if (!session?.active || this.loaded || this.loading) {
          return;
        }

        const key = { ...this.key };
        const revision = owner.current;
        const admission = captureConnectionAdmission(session, key);
        const current = () => owner.current === revision && admission.current() && isConnectionInfoParamEqual(key, this.key);

        try {
          this.exception = null;
          this.loading = true;
          const catalog = session.registry.get(driverCatalogState);

          if (!catalog) {
            throw new Error('The driver catalog is unavailable');
          }

          const epoch = session.registry.get(catalog.clearRevision);
          const [connectionAuthProperties, evidence, connectionNetworkHandlersConfig] = await Effect.runPromise(
            Effect.all(
              [connectionAuthPropertiesQuery.read(session, key), readConnectionEvidence(session, key), connectionNetworkHandlers.read(session, key)],
              { concurrency: 'unbounded' },
            ),
          );

          if (!current()) {
            return;
          }

          if (!connectionAuthProperties || !evidence.isCurrent()) {
            throw new Error('The connection authentication read was superseded');
          }

          const request = { driverId: evidence.connection.driverId };
          const view = catalog.query(request);
          await Effect.runPromise(
            session.run(
              session.registry.get(view).result._tag === 'Failure' ? catalog.refreshSnapshot(request, epoch) : catalog.readSnapshot(request, epoch),
            ),
          );

          if (!current()) {
            return;
          }

          const driver = session.registry.get(view).drivers[0];

          if (!driver || !evidence.isCurrent() || session.registry.get(catalog.clearRevision) !== epoch) {
            throw new Error('The connection driver is unavailable');
          }

          runInAction(() => {
            if (connectionAuthProperties.authNeeded) {
              const property = connectionAuthProperties?.authProperties.find(property => property.id === USER_NAME_PROPERTY_ID);

              if (property?.value) {
                this.config.credentials[USER_NAME_PROPERTY_ID] = property.value;
              }
            }

            for (const id of this.networkHandlers) {
              const handler = connectionNetworkHandlersConfig.find(handler => handler.id === id);

              if (handler && (handler.userName || handler.authType !== NetworkHandlerAuthType.Password)) {
                this.config.networkHandlersConfig.push({
                  id: handler.id,
                  authType: handler.authType,
                  userName: handler.userName,
                  password: handler.password,
                  savePassword: handler.savePassword,
                });
              }
            }

            this.config.saveCredentials = connectionAuthProperties.saveCredentials;
            this.connectionAuthProperties = connectionAuthProperties;
            this.driver = toCompatibleDriver(driver);

            this.loaded = true;
            this.admitted = admission.current;
          });
        } catch (exception: any) {
          if (current()) {
            runInAction(() => {
              this.exception = exception;
            });
          }
        } finally {
          if (owner.current === revision) {
            runInAction(() => {
              this.loading = false;
            });
          }
        }
      },
      admitted: () => false as boolean,
      async login() {
        const session = this.session;

        if (!session?.active || !this.loaded || this.authenticating || !this.admitted()) {
          return;
        }

        const revision = owner.current;
        const config = toJS(this.getConfig());
        const current = () => revision === owner.current && this.admitted() && isConnectionInfoParamEqual(this.key, config);

        try {
          this.authException = null;
          this.authenticating = true;
          const result = await Effect.runPromise(initializeDatabaseConnection(session, config));

          if (current() && cachedConnection(session, config) === result) {
            this.onInit?.();
          }
        } catch (exception: any) {
          if (current()) {
            runInAction(() => {
              this.authException = exception;
            });
          }
        } finally {
          if (revision === owner.current) {
            runInAction(() => {
              this.authenticating = false;
            });
          }
        }
      },
      getConfig() {
        const config: ConnectionInitConfig = {
          projectId: this.key.projectId,
          connectionId: this.key.connectionId,
        };

        if (this.authModelId) {
          if (Object.keys(this.config.credentials).length > 0) {
            config.credentials = this.config.credentials;
          }

          config.saveCredentials = this.config.saveCredentials;
        }

        if (this.config.networkHandlersConfig.length > 0) {
          config.networkCredentials = this.config.networkHandlersConfig;
        }

        return config;
      },
      isLoading() {
        return this.loading;
      },
      isLoaded() {
        return this.loaded;
      },
      isError() {
        return !!this.exception;
      },
    }),
    {
      authModelId: computed,
      config: observable,
      connectionAuthProperties: observable.ref,
      driver: observable.ref,
      authenticating: observable.ref,
      loading: observable.ref,
      loaded: observable.ref,
      exception: observable.ref,
      authException: observable.ref,
      load: action.bound,
      login: action.bound,
    },
    {
      session,
      key,
      networkHandlers,
      resetCredentials,
      onInit,
    },
  );

  useLayoutEffect(
    () => () => {
      owner.current++;
      runInAction(() => {
        state.loaded = false;
        state.loading = false;
        state.authenticating = false;
        state.driver = null;
        state.connectionAuthProperties = null;
        state.authException = null;
        state.exception = null;
        state.config = { credentials: {}, networkHandlersConfig: [], saveCredentials: false };
      });
    },
    [session, key.projectId, key.connectionId, state],
  );

  return state;
}
