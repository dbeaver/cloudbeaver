/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { AutoRunningTask, type ITask } from '@cloudbeaver/core-executor';
import { WindowsService } from '@cloudbeaver/core-routing';
import { type UserInfo } from '@cloudbeaver/core-sdk';
import { uuid } from '@cloudbeaver/core-utils';
import { AsyncTaskInfoService } from '@cloudbeaver/core-root';

import { type AuthProviderConfiguration } from './AuthProvidersResource.js';
import { type IFederatedLoginOptions, type ILoginOptions, UserInfoResource } from './UserInfoResource.js';

export interface IUserAuthConfiguration {
  providerId: string;
  configuration: AuthProviderConfiguration;
}

@injectable(() => [UserInfoResource, WindowsService, AsyncTaskInfoService])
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

  federatedLogin(providerId: string, { cancelOnClose, ...options }: IFederatedLoginOptions & { cancelOnClose?: boolean }): ITask<UserInfo | null> {
    let redirectWindow: Window | null = null;
    let popupClosed: Promise<void> | undefined;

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

        redirectWindow?.focus();

        if (cancelOnClose) {
          // A blocked popup is equivalent to closing it immediately.
          popupClosed = redirectWindow ? this.windowsService.waitWindowsClose(redirectWindow) : Promise.resolve();
        }
      }

      return result.taskInfo;
    });

    return new AutoRunningTask(
      async () => {
        try {
          await task.run();

          const result = popupClosed ? await Promise.race([task.promise, popupClosed]) : await task.promise;

          if (!result) {
            if (task.pending) {
              await task.cancelAsync();
            }

            return null;
          }

          await this.userInfoResource.syncData();

          return this.userInfoResource.data;
        } finally {
          if (redirectWindow) {
            this.windowsService.close(redirectWindow);
          }
        }
      },
      () => this.asyncTaskInfoService.cancel(task.id),
    );
  }
}
