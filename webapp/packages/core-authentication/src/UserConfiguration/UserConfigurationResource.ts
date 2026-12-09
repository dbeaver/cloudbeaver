/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

import type { UserData } from '../IUserDataStorage.js';
import { ActiveUser, type UserInfoResource } from '../UserInfoResource.js';

export class UserConfigurationResource extends CachedDataResource<UserData> {
  static readonly acquire = Effect.gen(function* acquireUserConfigurationData() {
    const graphQL = yield* GraphQLTransport;
    const user = yield* ActiveUser;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.sync(() => new UserConfigurationResource(graphQL, user)),
        configuration => Effect.sync(configuration.releaseListeners),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly onUserChanged = () => this.clear();
  private readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    userInfoResource: UserInfoResource,
  ) {
    super(() => ({}));

    const stopSync = this.sync(userInfoResource);
    userInfoResource.onUserChange.addHandler(this.onUserChanged);
    this.releaseListeners = () => {
      userInfoResource.onUserChange.removeHandler(this.onUserChanged);
      stopSync();
    };
  }

  async saveConfiguration(configuration: UserData): Promise<void> {
    await this.performUpdate(undefined, [], async () => {
      const { configuration: savedConfiguration } = await this.graphQLService.sdk.authSetUserConfiguration({ configuration });

      this.setData(savedConfiguration);
    });
  }

  protected async loader(): Promise<UserData> {
    const { user } = await this.graphQLService.sdk.getUserConfiguration();

    return user?.userConfiguration ?? {};
  }
}

export class UserConfigurationData extends Context.Service<UserConfigurationData, { readonly resource: Effect.Effect<UserConfigurationResource> }>()(
  '@cloudbeaver/core-authentication/UserConfigurationData',
) {
  static readonly layer = Layer.effect(
    UserConfigurationData,
    Effect.map(UserConfigurationResource.acquire, resource => UserConfigurationData.of({ resource })),
  );
}
