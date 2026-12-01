/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable } from 'mobx';

import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import {
  AppAuthService,
  AUTH_PROVIDER_LOCAL_ID,
  AuthProviderContext,
  AuthProviderService,
  AuthProvidersResource,
  type RequestedProvider,
  UserInfoResource,
  type UserLogoutInfo,
} from '@cloudbeaver/core-authentication';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { Executor, ExecutorInterrupter, type IExecutionContextProvider, type IExecutorHandler } from '@cloudbeaver/core-executor';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import { type ISessionAction, ServerConfigResource, sessionActionContext, SessionActionService, SessionDataResource } from '@cloudbeaver/core-root';
import { ScreenService, WindowsService } from '@cloudbeaver/core-routing';
import { EServerErrorCode, GQLError, GraphQLService } from '@cloudbeaver/core-sdk';
import { NavigationService } from '@cloudbeaver/core-ui';
import { errorOf, uuid } from '@cloudbeaver/core-utils';

import { AuthDialogService } from './Dialog/AuthDialogService.js';
import type { IAuthOptions } from './IAuthOptions.js';
import { isAutoLoginSessionAction } from './isAutoLoginSessionAction.js';

export type AuthEventType = 'before' | 'after';

@injectable(() => [
  ScreenService,
  AppAuthService,
  AuthDialogService,
  UserInfoResource,
  NotificationService,
  AdministrationScreenService,
  AuthProviderService,
  AuthProvidersResource,
  SessionDataResource,
  ServerConfigResource,
  WindowsService,
  SessionActionService,
  NavigationService,
  GraphQLService,
])
export class AuthenticationService extends Bootstrap {
  readonly onLogout: Executor<AuthEventType>;
  readonly onLogin: Executor<AuthEventType>;

  configureAuthProvider: (() => void) | null;
  configureIdentityProvider: (() => void) | null;

  private authPromise: Promise<DialogueStateResult> | null;
  private checkingAccess = false;

  constructor(
    private readonly screenService: ScreenService,
    private readonly appAuthService: AppAuthService,
    private readonly authDialogService: AuthDialogService,
    private readonly userInfoResource: UserInfoResource,
    private readonly notificationService: NotificationService,
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly authProviderService: AuthProviderService,
    private readonly authProvidersResource: AuthProvidersResource,
    private readonly sessionDataResource: SessionDataResource,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly windowsService: WindowsService,
    private readonly sessionActionService: SessionActionService,
    private readonly navigationService: NavigationService,
    private readonly graphQLService: GraphQLService,
  ) {
    super();

    this.onLogout = new Executor();
    this.onLogin = new Executor();

    this.onLogout.before(this.navigationService.navigationTask);
    this.onLogin.before(this.navigationService.navigationTask, undefined, () => userInfoResource.isAnonymous());

    this.authPromise = null;
    this.configureAuthProvider = null;
    this.configureIdentityProvider = null;
  }

  setConfigureAuthProvider(action: () => void): void {
    this.configureAuthProvider = action;
  }

  setConfigureIdentityProvider(action: () => void): void {
    this.configureIdentityProvider = action;
  }

  async authUser(providerId: string | null = null, linkUser?: boolean): Promise<void> {
    await this.auth(false, { providerId, linkUser });
  }

  async logout(providerId?: string, configurationId?: string): Promise<void> {
    const contexts = await this.onLogout.execute('before');

    if (ExecutorInterrupter.isInterrupted(contexts)) {
      return;
    }

    try {
      const logoutResult = await this.userInfoResource.logout(providerId, configurationId);

      this.handleRedirectLinks(logoutResult.result);

      if (!this.administrationScreenService.isConfigurationMode && !providerId) {
        this.screenService.navigateToRoot();
      }

      await this.onLogout.execute('after');
    } catch (exception: any) {
      this.notificationService.logException(exception, 'authentication_logout_error');
    }
  }

  // TODO handle all redirect links once we know what to do with multiple popups issue
  private handleRedirectLinks(userLogoutInfo: UserLogoutInfo) {
    const redirectLinks = userLogoutInfo.redirectLinks;

    if (redirectLinks.length) {
      const redirectLink = redirectLinks[0]!;

      if (redirectLink.sameTabRedirect) {
        window.location.replace(redirectLink.url);
        return;
      }

      const id = `okta-logout-id-${uuid()}`;

      const popup = this.windowsService.open(id, {
        url: redirectLink.url,
        target: id,
        width: 600,
        height: 700,
      });

      if (popup) {
        popup.blur();
        window.focus();
      }
    }
  }

  private async auth(persistent: boolean, options: IAuthOptions) {
    if (this.authPromise) {
      await this.waitAuth();
      return;
    }

    const contexts = await this.onLogin.execute('before');

    if (ExecutorInterrupter.isInterrupted(contexts)) {
      return;
    }

    options = observable(options);

    if (this.serverConfigResource.redirectOnFederatedAuth) {
      await this.authProvidersResource.load(CachedMapAllKey);

      const providers = this.authProvidersResource.getEnabledProviders();

      if (providers.length === 1) {
        const configurableProvider = providers.find(provider => provider.configurable);

        if (configurableProvider?.configurations?.length === 1) {
          const configuration = configurableProvider.configurations[0]!;

          options.providerId = configurableProvider.id;
          options.configurationId = configuration.id;
        }
      }
    }

    if (this.authPromise) {
      await this.waitAuth();
      return;
    }

    const authPromise = this.authDialogService
      .showLoginForm(persistent, options)
      .then(async ({ status }) => {
        if (status === DialogueStateResult.Rejected) {
          return status;
        }

        await this.onLogin.execute('after');

        return status;
      })
      .finally(() => {
        if (this.authPromise === authPromise) {
          this.authPromise = null;
        }
      });

    this.authPromise = authPromise;

    await authPromise;
  }

  private async requireAuthentication() {
    await this.waitAuth();

    const authNeeded = await this.appAuthService.isAuthNeeded();

    if (!authNeeded) {
      return;
    }

    await this.auth(true, { accessRequest: true, providerId: null, linkUser: false });
  }

  override register(): void {
    this.graphQLService.registerInterceptor(this.accessDeniedInterceptor.bind(this));

    // this.sessionDataResource.beforeLoad.addHandler(
    //   ExecutorInterrupter.interrupter(() => this.appAuthService.isAuthNeeded())
    // );

    this.sessionActionService.onAction.addHandler(this.authSessionAction.bind(this));
    this.sessionDataResource.onDataUpdate.addPostHandler(() => {
      this.requireAuthentication();
    });

    this.screenService.routeChange.addHandler(() => this.requireAuthentication());

    this.administrationScreenService.ensurePermissions.addHandler(async () => {
      await this.waitAuth();

      await this.userInfoResource.load();

      if (this.userInfoResource.isAuthenticated()) {
        return;
      }

      await this.auth(false, { providerId: null, linkUser: false, accessRequest: true });
    });

    this.authProviderService.requestAuthProvider.addHandler(this.requestAuthProviderHandler);
  }

  private async accessDeniedInterceptor<T>(request: Promise<T>): Promise<T> {
    try {
      return await request;
    } catch (exception) {
      if (errorOf(exception, GQLError)?.errorCode === EServerErrorCode.accessDenied && !this.checkingAccess && this.userInfoResource.hasAccess()) {
        // Keep recovery independent of the failed request: its resource may still be loading.
        void this.checkAccess().catch(error => this.notificationService.logException(error));
      }

      throw exception;
    }
  }

  private async checkAccess(): Promise<void> {
    this.checkingAccess = true;

    try {
      await this.userInfoResource.refresh();
      await this.requireAuthentication();
    } finally {
      this.checkingAccess = false;
    }
  }

  private async authSessionAction(data: ISessionAction | null, contexts: IExecutionContextProvider<ISessionAction | null>) {
    const action = contexts.getContext(sessionActionContext);

    if (isAutoLoginSessionAction(data)) {
      // Automatic and interactive login share the same gate so authentication checks
      // wait for the session task instead of opening a login dialog while it is running.
      const authPromise = Promise.resolve(this.userInfoResource.autoLogin(data['task-id'])).then(user => {
        if (user) {
          this.authDialogService.closeLoginForm();
        }

        return DialogueStateResult.Resolved;
      });

      this.authPromise = authPromise;

      try {
        await authPromise;
        action.process();
      } finally {
        if (this.authPromise === authPromise) {
          this.authPromise = null;
        }
      }
    }
  }

  private readonly requestAuthProviderHandler: IExecutorHandler<RequestedProvider> = async (data, contexts) => {
    await this.waitAuth();

    if (data.providerId === AUTH_PROVIDER_LOCAL_ID) {
      const provider = contexts.getContext(AuthProviderContext);
      provider.auth();

      return;
    }

    await this.authProvidersResource.load();
    await this.userInfoResource.load();

    if (!this.authProvidersResource.has(data.providerId)) {
      return;
    }

    if (!this.userInfoResource.hasToken(data.providerId, data.configurationId)) {
      await this.auth(false, { providerId: data.providerId, configurationId: data.configurationId });
    }

    if (this.userInfoResource.hasToken(data.providerId, data.configurationId)) {
      const provider = contexts.getContext(AuthProviderContext);
      provider.auth();
    }
  };

  private async waitAuth() {
    try {
      await this.authPromise;
    } catch {}
  }
}
