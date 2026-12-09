/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { computed, makeObservable, runInAction } from 'mobx';

import { AutoRunningTask, type ISyncExecutor, type ITask, SyncExecutor, whileTask } from '@cloudbeaver/core-executor';
import { CachedDataResource, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { type SessionResource, SessionStateResource } from '@cloudbeaver/core-root';
import {
  type AsyncTaskInfo,
  type FederatedAuthInfo,
  type AuthInfo,
  type AuthLogoutQuery,
  AuthStatus,
  type GraphQLService,
  GraphQLTransport,
  ServerInternalError,
  type UserInfo,
} from '@cloudbeaver/core-sdk';

import { AUTH_PROVIDER_LOCAL_ID } from './AUTH_PROVIDER_LOCAL_ID.js';
import { AuthProviderRegistry, type AuthProviderService } from './AuthProviderService.js';
import type { ELMRole } from './ELMRole.js';
import type { IAuthCredentials } from './IAuthCredentials.js';

export type UserLogoutInfo = AuthLogoutQuery['result'];

export interface ILoginOptions {
  credentials?: IAuthCredentials;
  configurationId?: string;
  linkUser?: boolean;
  forceSessionsLogout?: boolean;
}

export type IFederatedLoginOptions = Omit<ILoginOptions, 'credentials'>;

export const ANONYMOUS_USER_ID = 'anonymous';
export const UNAUTHORIZED_ID = 'unauthorized';

export class UserInfoResource extends CachedDataResource<UserInfo | null, void> {
  readonly releaseListeners: () => void;
  readonly onUserChange: ISyncExecutor<string>;
  readonly onException: ISyncExecutor<Error>;

  get authRole(): ELMRole | undefined {
    return this.data?.authRole as ELMRole | undefined;
  }

  get teams() {
    return this.data?.teams || [];
  }

  get parametersAvailable() {
    return this.data !== null;
  }

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly authProviderService: AuthProviderService,
    private readonly sessionResource: SessionResource,
  ) {
    super(() => null);

    this.onUserChange = new SyncExecutor();
    this.onException = new SyncExecutor();

    this.releaseListeners = this.sync(
      sessionResource,
      () => {},
      () => {},
    );

    makeObservable(this, {
      parametersAvailable: computed,
    });
  }

  isAnonymous(): this is { data: UserInfo } {
    return this.data?.isAnonymous === true;
  }

  isAuthenticated(): this is { data: UserInfo } {
    return !!this.data && !this.isAnonymous();
  }

  hasAccess(): this is { data: UserInfo } {
    return this.isAnonymous() || this.isAuthenticated();
  }

  isLinked(provideId: string): boolean {
    return this.data?.linkedAuthProviders.includes(provideId) || false;
  }

  getId(): string {
    return this.data?.userId || UNAUTHORIZED_ID;
  }

  hasToken(providerId: string, configurationId?: string): boolean {
    if (providerId === AUTH_PROVIDER_LOCAL_ID) {
      return true;
    }

    if (!this.data) {
      return false;
    }

    // TODO: will be changed due wrong origin in authTokens
    return this.data.authTokens.some(
      token => token.authProvider === providerId && (configurationId === undefined || token.authConfiguration === configurationId),
    );
  }

  async login(provider: string, { credentials, configurationId, linkUser, forceSessionsLogout }: ILoginOptions): Promise<AuthInfo> {
    let processedCredentials: Record<string, any> | undefined;

    if (credentials) {
      const processed = await this.authProviderService.processCredentials(provider, credentials);
      processedCredentials = processed.credentials;
    }

    const { authInfo } = await this.graphQLService.sdk.authLogin({
      provider,
      configuration: configurationId,
      credentials: processedCredentials,
      linkUser,
      forceSessionsLogout,
    });

    if (authInfo.userTokens && authInfo.authStatus === AuthStatus.Success) {
      await this.syncData();
    }

    return authInfo as AuthInfo;
  }

  async requestFederatedLogin(
    provider: string,
    { configurationId, linkUser, forceSessionsLogout }: IFederatedLoginOptions,
  ): Promise<FederatedAuthInfo> {
    const { result } = await this.graphQLService.sdk.federatedLogin({
      provider,
      configuration: configurationId,
      linkUser,
      forceSessionsLogout,
    });

    return result;
  }

  autoLogin(taskId: string): ITask<UserInfo | null> {
    let activeTask: ITask<AsyncTaskInfo> | undefined;

    return new AutoRunningTask<UserInfo | null>(
      async () => {
        activeTask = whileTask<AsyncTaskInfo>(
          taskInfo => {
            if (taskInfo.error) {
              throw new ServerInternalError(taskInfo.error);
            }

            return !taskInfo.running;
          },
          async () => {
            const { taskInfo } = await this.graphQLService.sdk.getAsyncTaskInfo({
              taskId,
              removeOnFinish: true,
            });

            return taskInfo;
          },
          1000,
          undefined,
          5 * 60 * 1000,
        );

        await activeTask;
        await this.syncData();

        return this.data;
      },
      () => {
        activeTask?.cancel();
      },
    );
  }

  async logout(provider?: string, configuration?: string): Promise<AuthLogoutQuery> {
    const result = await this.graphQLService.sdk.authLogout({
      provider,
      configuration,
    });

    const data = await this.loader();
    runInAction(() => {
      this.resetIncludes();
      this.setData(data);
      this.sessionResource.markOutdated();
    });

    return result;
  }

  async updatePreferences(preferences: Record<string, any>): Promise<UserInfo | null> {
    await this.performUpdate(undefined, [], async () => {
      const { user } = await this.graphQLService.sdk.updateUserPreferences({
        preferences,
      });

      this.setData(user as UserInfo | null);
    });

    return this.data;
  }

  async setConfigurationParameter(key: string, value: any): Promise<UserInfo | null> {
    await this.load();

    if (!this.parametersAvailable) {
      return this.data;
    }

    await this.performUpdate(undefined, [], async () => {
      await this.graphQLService.sdk.setUserConfigurationParameter({
        name: key,
        value,
      });

      if (this.data) {
        this.data.configurationParameters[key] = value;
      }

      this.onDataOutdated.execute();
    });

    return this.data;
  }

  async updateLocalPassword(oldPassword: string, newPassword: string): Promise<void> {
    await this.performUpdate(undefined, [], async () => {
      await this.graphQLService.sdk.authChangeLocalPassword({
        oldPassword: this.authProviderService.hashValue(oldPassword),
        newPassword: this.authProviderService.hashValue(newPassword),
      });
    });
  }

  async deleteConfigurationParameter(key: ResourceKeySimple<string>): Promise<UserInfo | null> {
    await this.load();

    if (!this.parametersAvailable) {
      return this.data;
    }

    const keyList: string[] = [];
    await this.performUpdate(undefined, [], async () => {
      await ResourceKeyUtils.forEachAsync(key, async name => {
        await this.graphQLService.sdk.setUserConfigurationParameter({
          name,
          value: null,
        });

        keyList.push(name);
      });

      runInAction(() => {
        for (const item of keyList) {
          delete this.data?.configurationParameters[item];
        }
      });

      this.onDataOutdated.execute();
    });

    return this.data;
  }

  getConfigurationParameter(key: string): any {
    return this.data?.configurationParameters[key];
  }

  async syncData(): Promise<void> {
    this.resetIncludes();
    this.setData(await this.loader());
    this.sessionResource.markOutdated();
  }

  protected async loader(key: void): Promise<UserInfo | null> {
    try {
      const { user } = await this.graphQLService.sdk.getActiveUser({});

      return (user as UserInfo | null) || null;
    } catch (exception: any) {
      if (this.onException.isEmpty) {
        throw exception;
      }

      this.onException.execute(exception);

      return null;
    }
  }

  protected override setData(data: UserInfo | null): void {
    const prevUserId = this.getId();
    super.setData(data);
    const currentUserId = this.getId();

    if (prevUserId !== currentUserId) {
      this.onUserChange.execute(currentUserId);
    }
  }
}

export class ActiveUser extends Context.Service<ActiveUser, UserInfoResource>()('@cloudbeaver/core-authentication/ActiveUser') {
  static readonly layer = Layer.effect(
    ActiveUser,
    Effect.gen(function* makeActiveUser() {
      const graphQL = yield* GraphQLTransport;
      const providers = yield* AuthProviderRegistry;
      const session = yield* SessionStateResource;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new UserInfoResource(graphQL, providers, session)),
        resource => Effect.sync(resource.releaseListeners),
      );
    }),
  );
}
