/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { AutoRunningTask, type ITask } from '@cloudbeaver/core-executor';
import { type AsyncTaskInfoService, AsyncTasks } from '@cloudbeaver/core-root';
import { ApplicationWindows, type WindowsService } from '@cloudbeaver/core-routing';
import type { UserInfo } from '@cloudbeaver/core-sdk';
import { uuid } from '@cloudbeaver/core-utils';

import { type AuthProviderConfiguration } from './AuthProvidersResource.js';
import { ActiveUser, type IFederatedLoginOptions, type ILoginOptions, type UserInfoResource } from './UserInfoResource.js';

export interface IUserAuthConfiguration {
  providerId: string;
  configuration: AuthProviderConfiguration;
}

export class AuthInfoService {
  get userInfo(): UserInfo | null {
    return this.userInfoResource.data;
  }

  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly windowsService: WindowsService,
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
  ) {}

  async login(providerId: string, options: ILoginOptions): Promise<UserInfo | null> {
    await this.userInfoResource.login(providerId, options);
    return this.userInfoResource.data;
  }

  federatedLogin(providerId: string, options: IFederatedLoginOptions): ITask<UserInfo | null> {
    let redirectWindow: Window | null = null;

    const task = this.asyncTaskInfoService.create(async () => {
      const result = await this.userInfoResource.requestFederatedLogin(providerId, options);

      if (result.redirectLink) {
        const id = uuid();
        redirectWindow = this.windowsService.open(id, {
          url: result.redirectLink,
          target: id,
          width: 600,
          height: 700,
        });

        if (redirectWindow) {
          redirectWindow.focus();
        }
      }

      return result.taskInfo;
    });

    return new AutoRunningTask(
      async () => {
        await this.asyncTaskInfoService.run(task);
        await this.userInfoResource.syncData();

        if (redirectWindow) {
          this.windowsService.close(redirectWindow);
        }

        return this.userInfoResource.data;
      },
      () => this.asyncTaskInfoService.cancel(task.id),
    );
  }
}

export class AuthInfo extends Context.Service<AuthInfo, AuthInfoService>()('@cloudbeaver/core-authentication/AuthInfo') {
  static readonly layer = Layer.effect(
    AuthInfo,
    Effect.gen(function* makeAuthInfo() {
      const user = yield* ActiveUser;
      const windows = yield* ApplicationWindows;
      const tasks = yield* AsyncTasks;

      return new AuthInfoService(user, windows, tasks.legacy);
    }),
  );
}
