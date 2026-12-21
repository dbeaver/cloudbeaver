/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import type { ServerConfigResource } from '@cloudbeaver/core-root';
import type { ILoadableState } from '@cloudbeaver/core-utils';

import type { UserInfoResource } from './UserInfoResource.js';

export class AppAuthService {
  get authenticated(): boolean {
    return this.serverConfigResource.configurationMode || this.userInfoResource.hasAccess();
  }

  get loaders(): ILoadableState[] {
    return [this.userInfoResource.loader(), this.serverConfigResource.loaderState()];
  }

  readonly auth: IExecutor<boolean>;

  private registered = false;
  private readonly lifetime: { current: AppAuthService | undefined } = { current: this };

  private readonly onUserDataUpdate = (): void => {
    const sessionCurrent = this.userInfoResource.captureSessionAdmission();
    const current = () => this.lifetime.current === this && sessionCurrent();

    if (current()) {
      void this.readAndPublishAuth(current).catch(error => {
        if (current()) {
          console.error(error);
        }
      });
    }
  };

  constructor(
    private readonly serverConfigResource: ServerConfigResource,
    private readonly userInfoResource: UserInfoResource,
  ) {
    this.auth = new Executor();
  }

  register(): void {
    if (this.registered || !this.lifetime.current) {
      return;
    }

    this.registered = true;
    this.userInfoResource.onDataUpdate.addHandler(this.onUserDataUpdate);
  }

  [Symbol.dispose](): void {
    if (!this.lifetime.current) {
      return;
    }

    this.lifetime.current = undefined;

    if (this.registered) {
      this.userInfoResource.onDataUpdate.removeHandler(this.onUserDataUpdate);
    }
  }

  async isAuthNeeded(): Promise<boolean> {
    const config = await this.serverConfigResource.load();

    if (!config) {
      throw new Error("Can't configure Authentication");
    }

    await this.userInfoResource.load();

    return !this.serverConfigResource.configurationMode && !this.userInfoResource.hasAccess();
  }

  authUser(): Promise<boolean> {
    return this.readAndPublishAuth();
  }

  private async readAndPublishAuth(isCurrent: () => boolean = () => true): Promise<boolean> {
    const userInfo = await this.userInfoResource.load();

    const state = userInfo !== null;

    if (isCurrent()) {
      await this.auth.execute(state);
    }

    return state;
  }
}
