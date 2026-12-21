/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable, untracked } from 'mobx';
import { useEffect } from 'react';

import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { AuthInfoService, type AuthProvider, type AuthProviderConfiguration, type IAuthCredentials } from '@cloudbeaver/core-authentication';
import {
  useSessionNotifications,
  useSessionDialogs,
  ConfirmationDialog,
  useEnabledAuthProviderIds,
  useObservableRef,
  usePublicAuthProviders,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { UIError } from '@cloudbeaver/core-events';
import type { ITask } from '@cloudbeaver/core-executor';
import { EServerErrorCode, GQLError, type UserInfo } from '@cloudbeaver/core-sdk';
import { errorOf, isArraysEqual } from '@cloudbeaver/core-utils';

import { FEDERATED_AUTH } from './FEDERATED_AUTH.js';

interface IData {
  state: IState;
  exception: Error | null;
  authenticating: boolean;
  authTask: ITask<UserInfo | null> | null;
  destroyed: boolean;
  configure: boolean;
  adminPageActive: boolean;
  enabledIds: readonly string[];
  providers: AuthProvider[];
  federatedProviders: AuthProvider[];
  tabIds: string[];

  login: (linkUser: boolean, provider?: AuthProvider, configuration?: AuthProviderConfiguration) => Promise<void>;
  federatedLogin: (provider: AuthProvider, configuration: AuthProviderConfiguration) => Promise<void>;
}

interface IState {
  tabId: string | null;
  activeProvider: AuthProvider | null;
  activeConfiguration: AuthProviderConfiguration | null;
  credentials: IAuthCredentials;
  tabIds: string[];
  isTooManySessions: boolean;
  forceSessionsLogout: boolean;
  switchAuthMode: (tabId: string | null, resetError?: boolean) => void;
  setActiveProvider: (provider: AuthProvider | null, configuration: AuthProviderConfiguration | null) => void;
  resetErrorState: VoidFunction;
}

interface IAuthSelectionState extends IState {
  exception: Error | null;
  setException: (exception: Error | null) => void;
  syncTabIds: (tabIds: string[]) => void;
}

export function useAuthDialogState(accessRequest: boolean, providerId: string | null, configurationId?: string): IData {
  const catalog = usePublicAuthProviders();
  const enabledIds = useEnabledAuthProviderIds();
  const administrationScreenService = useService(AdministrationScreenService);
  const authInfoService = useService(AuthInfoService);
  const notificationService = useSessionNotifications();
  const commonDialogService = useSessionDialogs();

  const adminPageActive = administrationScreenService.isAdministrationPageActive;
  const providers = catalog.readRows().slice().sort(compareProviders);

  const activeProviders = providers.filter(provider => {
    if (provider.federated || provider.trusted || provider.private || provider.authHidden) {
      return false;
    }

    if (provider.configurable && (provider.configurations?.length ?? 0) === 0) {
      return false;
    }

    if (providerId !== null) {
      return provider.id === providerId;
    }

    const active = enabledIds.includes(provider.id);

    if (active) {
      return true;
    }

    return false;
  });

  const federatedProviders = providers.filter(
    provider => provider.federated && provider.configurable && (provider.configurations?.length || 0) > 0 && enabledIds.includes(provider.id),
  );

  const tabIds = activeProviders
    .map(provider => {
      if (provider.configurable) {
        return provider.configurations?.map(configuration => getAuthProviderTabId(provider, configuration)) ?? [];
      }

      return provider.id;
    })
    .flat();

  if (federatedProviders.length > 0) {
    tabIds.push(FEDERATED_AUTH);
  }

  const state = useObservableRef<IAuthSelectionState>(
    () => ({
      tabId: null,
      activeProvider: null,
      activeConfiguration: null,
      tabIds,
      credentials: {
        profile: '0',
        credentials: {},
      },
      isTooManySessions: false,
      forceSessionsLogout: false,
      exception: null,
      syncTabIds(tabIds): void {
        untracked(() => {
          if (!isArraysEqual(this.tabIds, tabIds, undefined, true)) {
            this.tabIds = tabIds;
          }
        });
      },
      setException(exception): void {
        this.exception = exception;
      },
      switchAuthMode(tabId: string | null, resetError = true): void {
        if (tabId !== null && tabId === this.tabId) {
          return;
        }

        if (tabId !== null && this.tabIds.includes(tabId)) {
          this.tabId = tabId;
        } else {
          this.tabId = this.tabIds[0] ?? null;
        }

        if (resetError) {
          this.resetErrorState();
        }
      },
      resetErrorState(): void {
        this.isTooManySessions = false;
        this.forceSessionsLogout = false;
        this.exception = null;
      },
      setActiveProvider(provider: AuthProvider | null, configuration: AuthProviderConfiguration | null): void {
        const providerChanged = this.activeProvider?.id !== provider?.id;
        const configurationChanged = this.activeConfiguration?.id !== configuration?.id;

        this.activeProvider = provider;
        this.activeConfiguration = configuration;

        if (providerChanged || configurationChanged) {
          this.credentials.profile = '0';
          this.credentials.credentials = {};
        }

        if (provider) {
          if (provider.federated) {
            this.switchAuthMode(FEDERATED_AUTH);
          } else {
            this.switchAuthMode(getAuthProviderTabId(provider, configuration));
          }
        } else {
          this.switchAuthMode(null, false);
        }
      },
    }),
    {
      tabId: observable.ref,
      tabIds: observable.ref,
      activeProvider: observable.ref,
      activeConfiguration: observable.ref,
      credentials: observable,
      isTooManySessions: observable.ref,
      forceSessionsLogout: observable.ref,
      exception: observable.ref,
      switchAuthMode: action.bound,
      setActiveProvider: action.bound,
      resetErrorState: action.bound,
    },
    false,
  );

  state.syncTabIds(tabIds);

  const data = useObservableRef<IData>(
    () => ({
      get exception(): Error | null {
        return state.exception;
      },
      set exception(exception: Error | null) {
        state.setException(exception);
      },
      authenticating: false,
      authTask: null,
      destroyed: false,

      get configure(): boolean {
        if (state.activeProvider) {
          return !this.enabledIds.includes(state.activeProvider.id);
        }

        return false;
      },
      async login(linkUser: boolean, provider?: AuthProvider, configuration?: AuthProviderConfiguration): Promise<void> {
        provider = (provider || state.activeProvider) ?? undefined;
        configuration = (configuration || state.activeConfiguration) ?? undefined;

        if (!provider || this.authenticating) {
          return;
        }

        if (state.isTooManySessions && state.forceSessionsLogout) {
          const { status } = await commonDialogService.open(ConfirmationDialog, {
            title: 'authentication_auth_force_session_logout_popup_title',
            message: 'authentication_auth_force_session_logout_popup_message',
          });

          if (status === DialogueStateResult.Rejected) {
            throw new UIError('Force session logout confirmation dialog rejected');
          }
        }

        this.authenticating = true;
        state.isTooManySessions = false;

        try {
          this.state.setActiveProvider(provider, configuration ?? null);

          if (provider.federated && configuration) {
            await this.federatedLogin(provider, configuration);
          } else {
            await authInfoService.login(provider.id, {
              configurationId: configuration?.id,
              credentials: {
                ...state.credentials,
                credentials: {
                  ...state.credentials.credentials,
                  user: state.credentials.credentials['user']?.trim(),
                  password: state.credentials.credentials['password']?.trim(),
                },
              },
              forceSessionsLogout: state.forceSessionsLogout,
              linkUser,
            });
          }
        } catch (exception: any) {
          const gqlError = errorOf(exception, GQLError);

          if (gqlError?.errorCode === EServerErrorCode.tooManySessions) {
            state.isTooManySessions = true;
          }

          if (this.destroyed) {
            notificationService.logException(exception, 'Login failed');
          } else {
            this.exception = exception;
          }

          throw exception;
        } finally {
          this.authTask = null;
          this.authenticating = false;

          if (provider.federated) {
            this.state.setActiveProvider(null, null);
            this.state.switchAuthMode(FEDERATED_AUTH, false);
          }
        }

        return;
      },
      async federatedLogin(provider: AuthProvider, configuration: AuthProviderConfiguration): Promise<void> {
        this.authTask = authInfoService.federatedLogin(provider.id, {
          configurationId: configuration.id,
          forceSessionsLogout: state.forceSessionsLogout,
          linkUser: false,
        });

        await this.authTask;
      },
    }),
    {
      state: observable.ref,
      authenticating: observable.ref,
      authTask: observable.ref,
      tabIds: observable.ref,
      configure: computed,
      adminPageActive: observable.ref,
      enabledIds: observable.ref,
    },
    {
      state,
      adminPageActive,
      enabledIds,
      tabIds,
      providers: activeProviders,
      federatedProviders,
    },
  );

  useEffect(
    () => () => {
      data.destroyed = true;

      if (data.authTask?.executing) {
        data.authTask?.cancel();
      }
    },
    [data],
  );

  if (!data.authenticating) {
    const selected = state.activeProvider;
    const selectedConfiguration = state.activeConfiguration;
    const currentProvider = selected ? providers.find(provider => provider.id === selected.id) : null;
    const currentConfiguration = selectedConfiguration
      ? currentProvider?.configurations?.find(configuration => configuration.id === selectedConfiguration.id)
      : null;

    if (tabIds.length === 0) {
      if (state.tabId !== null || selected) {
        state.setActiveProvider(null, null);
      }
    } else if (
      state.tabId === null ||
      !tabIds.includes(state.tabId) ||
      (selected && !currentProvider) ||
      (selectedConfiguration && !currentConfiguration)
    ) {
      const provider = providers.find(provider => provider.id === providerId) || activeProviders[0] || null;
      const configuration =
        provider?.configurations?.find(configuration => configuration.id === configurationId) || provider?.configurations?.[0] || null;

      state.setActiveProvider(provider, configuration);
    } else if (currentProvider && (selected !== currentProvider || selectedConfiguration !== currentConfiguration)) {
      state.setActiveProvider(currentProvider, currentConfiguration ?? null);
    }
  }

  return data;
}

function compareProviders(providerA: AuthProvider, providerB: AuthProvider): number {
  if (providerA.defaultProvider === providerB.defaultProvider) {
    return providerA.label.localeCompare(providerB.label);
  }

  if (providerA.defaultProvider) {
    return -1;
  }

  return 1;
}

export function getAuthProviderTabId(provider: AuthProvider, configuration?: AuthProviderConfiguration | null): string {
  if (!configuration) {
    return provider.id;
  }

  return provider.id + '_' + configuration.id;
}
