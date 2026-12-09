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
import { type AdminOriginDetailsFragment, type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

import { UsersCatalog, type UsersResource } from './UsersResource.js';

export class UsersOriginDetailsResource extends CachedMapResource<string, AdminOriginDetailsFragment> {
  static readonly acquire = Effect.gen(function* acquireUsersOriginDetails() {
    const graphQL = yield* GraphQLTransport;
    const users = yield* UsersCatalog;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.flatMap(users.resource, resource =>
        Effect.acquireRelease(
          Effect.sync(() => new UsersOriginDetailsResource(graphQL, resource)),
          origins => Effect.sync(origins.releaseListeners),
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

  protected async loader(originalKey: ResourceKey<string>): Promise<Map<string, AdminOriginDetailsFragment>> {
    const all = this.aliases.isAlias(originalKey, CachedMapAllKey);
    const keys = resourceKeyList<string>([]);

    if (all) {
      throw new Error('Loading all users is prohibited');
    }

    const userMetaParametersList: AdminOriginDetailsFragment[] = [];

    await ResourceKeyUtils.forEachAsync(originalKey, async key => {
      let userId: string | undefined;

      if (!isResourceAlias(key)) {
        userId = key;
      }

      if (userId !== undefined) {
        const { user } = await this.graphQLService.sdk.getAdminUserOriginDetails({
          userId,
        });

        keys.push(userId);
        userMetaParametersList.push(user);
      }
    });

    this.set(keys, userMetaParametersList);

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class UsersOriginDetails extends Context.Service<UsersOriginDetails, { readonly resource: Effect.Effect<UsersOriginDetailsResource> }>()(
  '@cloudbeaver/core-authentication/UsersOriginDetails',
) {
  static readonly layer = Layer.effect(
    UsersOriginDetails,
    Effect.map(UsersOriginDetailsResource.acquire, resource => UsersOriginDetails.of({ resource })),
  );
}
