/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Bootstrap } from '@cloudbeaver/core-di';

import { UserConfigurationLifecycle, type UserConfigurationService } from './UserConfiguration/UserConfigurationService.js';
import { ActiveUser, type UserInfoResource } from './UserInfoResource.js';

export class UserConfigurationBootstrap extends Bootstrap {
  constructor(
    private readonly userInfoResource: UserInfoResource,
    private readonly userConfigurationService: UserConfigurationService,
  ) {
    super();
  }

  override register(): void {
    this.userConfigurationService.register();
  }

  override async load(): Promise<void> {
    await this.userInfoResource.load();
  }
}

export class UserConfigurationStartup extends Context.Service<UserConfigurationStartup, Effect.Effect<UserConfigurationBootstrap>>()(
  '@cloudbeaver/core-authentication/UserConfigurationStartup',
) {
  static readonly layer = Layer.effect(
    UserConfigurationStartup,
    Effect.gen(function* makeUserConfigurationStartup() {
      const user = yield* ActiveUser;
      const configuration = yield* UserConfigurationLifecycle;

      return yield* Effect.cached(Effect.map(configuration, service => new UserConfigurationBootstrap(user, service)));
    }),
  );
}
