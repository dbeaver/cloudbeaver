/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { CachedDataResource, type ResourceKey } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

import { ActiveUser, type UserInfoResource } from './UserInfoResource.js';
import type { UserMetaParameter } from './UserMetaParametersResource.js';

export class UserInfoMetaParametersResource extends CachedDataResource<UserMetaParameter | undefined> {
  readonly releaseListeners: () => void;
  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly userInfoResource: UserInfoResource,
  ) {
    super(() => undefined, undefined);

    this.releaseListeners = this.sync(this.userInfoResource);
  }

  protected async loader(param: ResourceKey<void>): Promise<UserMetaParameter | undefined> {
    const { user } = await this.graphQLService.sdk.getActiveUserMetaParameters();

    return user?.metaParameters;
  }
}

export class UserInfoMetaParametersData extends Context.Service<
  UserInfoMetaParametersData,
  { readonly resource: Effect.Effect<UserInfoMetaParametersResource> }
>()('@cloudbeaver/core-authentication/UserInfoMetaParametersData') {
  static readonly layer = Layer.effect(
    UserInfoMetaParametersData,
    Effect.gen(function* makeUserInfoMetaParametersData() {
      const graphQL = yield* GraphQLTransport;
      const user = yield* ActiveUser;
      const scope = yield* Effect.scope;
      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new UserInfoMetaParametersResource(graphQL, user)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));

      return UserInfoMetaParametersData.of({ resource });
    }),
  );
}
