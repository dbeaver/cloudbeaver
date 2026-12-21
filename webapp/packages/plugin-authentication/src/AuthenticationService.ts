/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ActiveUserReadSuperseded } from '@cloudbeaver/core-authentication/Effect/compatibility/readActiveUser.js';
import { registerProviderLogin } from '@cloudbeaver/core-authentication/Effect/state/providerAdmission.js';
import { observable } from 'mobx';

import { AdministrationScreenService, registerAdministrationPermissionCheck } from '@cloudbeaver/core-administration';
import { AppAuthService, PublicAuthProviderAccess, UserInfoResource, type UserLogoutInfo } from '@cloudbeaver/core-authentication';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { NotificationService } from '@cloudbeaver/core-events';
import { type Executor, ExecutorInterrupter, type IExecutionContextProvider, type IExecutorHandler } from '@cloudbeaver/core-executor';
import { type ISessionAction, ServerConfigResource, sessionActionContext, SessionActionService } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { observeSessionReadiness } from '@cloudbeaver/core-root/Effect/state/sessionReadiness.js';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ScreenService, WindowsService } from '@cloudbeaver/core-routing';
import { NavigationService } from '@cloudbeaver/core-ui';
import { uuid } from '@cloudbeaver/core-utils';

import {
  type acquireAuthenticationEvents,
  AuthenticationEvents,
  type IAuthenticationBeforeLinks,
  type IAuthenticationLoginRegistration,
  retainAuthenticationBeforeLinks,
  retainAuthenticationLoginHandler,
} from './AuthenticationEvents.js';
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
  PublicAuthProviderAccess,
  EffectCompatibilityBootstrap,
  ServerConfigResource,
  WindowsService,
  SessionActionService,
  NavigationService,
])
export class AuthenticationService extends Bootstrap {
  readonly onLogout: Executor<AuthEventType>;
  readonly onLogin: Executor<AuthEventType>;

  configureAuthProvider: (() => void) | null;
  configureIdentityProvider: (() => void) | null;

  private authPromise: Promise<DialogueStateResult> | null;

  constructor(
    private readonly screenService: ScreenService,
    private readonly appAuthService: AppAuthService,
    private readonly authDialogService: AuthDialogService,
    private readonly userInfoResource: UserInfoResource,
    private readonly notificationService: NotificationService,
    private readonly administrationScreenService: AdministrationScreenService,
    private readonly authProviders: PublicAuthProviderAccess,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly windowsService: WindowsService,
    private readonly sessionActionService: SessionActionService,
    navigationService: NavigationService,
    private readonly events?: ReturnType<typeof acquireAuthenticationEvents>,
  ) {
    super();

    const { onLogout, onLogin } = events ?? AuthenticationEvents.unscoped(navigationService.navigationTask, () => userInfoResource.isAnonymous());
    this.onLogout = onLogout;
    this.onLogin = onLogin;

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

  registerLoginHandler(handler: IExecutorHandler<AuthEventType>): IAuthenticationLoginRegistration {
    if (this.events?.onLogin === this.onLogin) {
      return this.events.registerLoginHandler(handler);
    }

    return retainAuthenticationLoginHandler(this.onLogin, handler);
  }

  retainBeforeAuthentication<T>(links: IAuthenticationBeforeLinks<T>): () => void {
    if (this.events?.onLogin === this.onLogin && this.events.onLogout === this.onLogout) {
      return this.events.retainBeforeLinks(links);
    }

    return retainAuthenticationBeforeLinks(this, links);
  }

  async authUser(providerId: string | null = null, linkUser?: boolean): Promise<void> {
    await this.auth(false, { providerId, linkUser });
  }

  async logout(providerId?: string, configurationId?: string): Promise<void> {
    const contexts = await this.onLogout.execute('before');

    if (this.events?.isActive() === false || ExecutorInterrupter.isInterrupted(contexts)) {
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

  private async auth(persistent: boolean, options: IAuthOptions, current: () => boolean = () => true) {
    if (!current() || !this.screenService.routerService.active) {
      return;
    }

    if (this.authPromise) {
      await this.waitAuth();
      return;
    }

    const contexts = await this.onLogin.execute('before');

    if (!current() || !this.screenService.routerService.active || ExecutorInterrupter.isInterrupted(contexts)) {
      return;
    }

    options = observable(options);

    if (this.serverConfigResource.redirectOnFederatedAuth) {
      const rows = await this.authProviders.read();

      if (!current() || !this.screenService.routerService.active) {
        return;
      }

      const providers = this.authProviders.enabledIds.flatMap(id => rows.filter(provider => provider.id === id));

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

    this.authPromise = this.authDialogService
      .showLoginForm(persistent, options)
      .then(async ({ status }) => {
        if (!this.screenService.routerService.active || status === DialogueStateResult.Rejected) {
          return status;
        }

        await this.onLogin.execute('after');

        return status;
      })
      .finally(() => {
        this.authPromise = null;
      });

    await this.authPromise;
  }

  private async requireAuthentication() {
    await this.waitAuth();

    if (!this.screenService.routerService.active) {
      return;
    }

    let authNeeded: boolean;

    try {
      authNeeded = await this.appAuthService.isAuthNeeded();
    } catch (error) {
      // The replacement session owns its own authentication check.
      if (error instanceof ActiveUserReadSuperseded) {
        return;
      }

      throw error;
    }

    if (!authNeeded || !this.screenService.routerService.active) {
      return;
    }

    const config = await this.serverConfigResource.load();

    if (config.configurationMode || !this.screenService.routerService.active) {
      return;
    }

    await this.auth(true, { accessRequest: true, providerId: null, linkUser: false });
  }

  override register(): void {
    this.registerWithAdministrationPermissions();
  }

  registerWithAdministrationPermissions(registration?: ApplicationRegistration): void {
    // this.sessionDataResource.beforeLoad.addHandler(
    //   ExecutorInterrupter.interrupter(() => this.appAuthService.isAuthNeeded())
    // );

    this.sessionActionService.onAction.addHandler(this.sessionAction);
    this.stopReadiness = observeSessionReadiness(this.effects.application, { accepted: this.sessionChanged });
    this.screenService.routeChange.addHandler(this.routeChanged);

    const checkPermissions = async () => {
      await this.waitAuth();

      await this.userInfoResource.load();

      if (this.userInfoResource.isAuthenticated()) {
        return;
      }

      await this.auth(false, { providerId: null, linkUser: false, accessRequest: true });
    };

    const { ensurePermissions } = this.administrationScreenService;

    if (!registration || !registerAdministrationPermissionCheck(registration, ensurePermissions, checkPermissions)) {
      ensurePermissions.addHandler(checkPermissions);
      this.releasePermissionCheck = () => ensurePermissions.removeHandler(checkPermissions);
    }

    this.releaseProviderLogin = registerProviderLogin(this.effects.application, {
      wait: () => this.waitAuth(),
      open: (providerId, configurationId, current) => this.auth(false, { providerId, configurationId }, current),
    });
  }

  private readonly sessionAction = this.authSessionAction.bind(this);
  private readonly sessionChanged = () => {
    void this.requireAuthentication().catch(error => this.notificationService.logException(error));
  };
  private readonly routeChanged = () => this.requireAuthentication();
  private releasePermissionCheck?: () => void;
  private releaseProviderLogin?: () => void;
  private stopReadiness?: () => void;

  protected override dispose(): void {
    this.sessionActionService.onAction.removeHandler(this.sessionAction);
    this.stopReadiness?.();
    this.screenService.routeChange.removeHandler(this.routeChanged);
    this.releaseProviderLogin?.();
    this.releasePermissionCheck?.();
  }

  private async authSessionAction(data: ISessionAction | null, contexts: IExecutionContextProvider<ISessionAction | null>) {
    const action = contexts.getContext(sessionActionContext);

    if (isAutoLoginSessionAction(data)) {
      const user = await this.userInfoResource.autoLogin(data['auth-id'], false);

      if (user) {
        //we request this method/request bc login form can be opened automatically.
        //in case when authentication is required,
        //loin form may be opened and we need to close it
        this.authDialogService.closeLoginForm();
      }

      action.process();
    }
  }

  private async waitAuth() {
    try {
      await this.authPromise;
    } catch {}
  }
}
