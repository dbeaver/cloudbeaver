/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import {
  CachedMapAllKey,
  CachedMapResource,
  isResourceAlias,
  type ResourceKey,
  resourceKeyList,
  type ResourceKeySimple,
  ResourceKeyUtils,
} from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

import type { UserMetaParameter } from './UserMetaParametersResource.js';
import { UsersCatalog, type UsersResource } from './UsersResource.js';

export class UsersMetaParametersResource extends CachedMapResource<string, UserMetaParameter> {
  static readonly acquire = Effect.gen(function* acquireUsersMetaParameters() {
    const graphQL = yield* GraphQLTransport;
    const users = yield* UsersCatalog;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.flatMap(users.resource, resource =>
        Effect.acquireRelease(
          Effect.sync(() => new UsersMetaParametersResource(graphQL, resource)),
          parameters => Effect.sync(parameters.releaseListeners),
        ),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly onUserDeleted = (key: ResourceKeySimple<string>) => this.delete(key);
  private readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly usersResource: UsersResource,
  ) {
    super();

    const stopSync = this.sync(this.usersResource);
    this.usersResource.onItemDelete.addHandler(this.onUserDeleted);
    this.releaseListeners = () => {
      this.usersResource.onItemDelete.removeHandler(this.onUserDeleted);
      stopSync();
    };
  }

  async setMetaParameters(userId: string, parameters: Record<string, any>): Promise<void> {
    await this.performUpdate(userId, undefined, async () => {
      await this.graphQLService.sdk.saveUserMetaParameters({ userId, parameters });

      if (this.data) {
        this.data.set(userId, parameters as UserMetaParameter);
      }
    });
  }

  protected async loader(originalKey: ResourceKey<string>): Promise<Map<string, UserMetaParameter>> {
    const all = this.aliases.isAlias(originalKey, CachedMapAllKey);
    const keys = resourceKeyList<string>([]);

    if (all) {
      throw new Error('Loading all users is prohibited');
    }

    const userMetaParametersList: UserMetaParameter[] = [];

    await ResourceKeyUtils.forEachAsync(originalKey, async key => {
      let userId: string | undefined;

      if (!isResourceAlias(key)) {
        userId = key;
      }

      if (userId !== undefined) {
        const { user } = await this.graphQLService.sdk.getAdminUserMetaParameters({
          userId,
        });

        keys.push(userId);
        userMetaParametersList.push(user.metaParameters);
      }
    });

    this.set(keys, userMetaParametersList);

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class UsersMetaParameters extends Context.Service<UsersMetaParameters, { readonly resource: Effect.Effect<UsersMetaParametersResource> }>()(
  '@cloudbeaver/core-authentication/UsersMetaParameters',
) {
  static readonly layer = Layer.effect(
    UsersMetaParameters,
    Effect.map(UsersMetaParametersResource.acquire, resource => UsersMetaParameters.of({ resource })),
  );
}
