/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Executor, ExecutorInterrupter, type IExecutor } from '@cloudbeaver/core-executor';
import type { CachedResource, ResourceKey } from '@cloudbeaver/core-resource';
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
  private readonly releaseRequirements: Array<() => void> = [];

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

    for (const release of this.releaseRequirements.splice(0)) {
      release();
    }
  }

  requireAuthentication<T = void>(resource: CachedResource<any, any, T, any, any>, map?: (param: T | undefined) => T): this {
    const lifetime = this.lifetime;
    resource
      .before(async () => {
        await lifetime.current?.userInfoResource.load();
      })
      .before(ExecutorInterrupter.interrupter<ResourceKey<T>>(() => !lifetime.current?.authenticated));

    if (lifetime.current) {
      const updates = this.userInfoResource.onDataOutdated;
      const invalidate = () => {
        if (lifetime.current) {
          resource.markOutdated(map?.(undefined));
        }
      };

      this.releaseRequirements.push(() => updates.removeHandler(invalidate));
      updates.addHandler(invalidate);
    }

    return this;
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
