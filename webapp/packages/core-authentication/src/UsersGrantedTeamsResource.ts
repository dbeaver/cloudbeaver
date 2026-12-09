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
import { type GetUserGrantedTeamsQuery, type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

import { UsersCatalog, type UsersResource } from './UsersResource.js';

type UserGrantedTeams = GetUserGrantedTeamsQuery['user']['grantedTeamsInfo'];

export class UsersGrantedTeamsResource extends CachedMapResource<string, UserGrantedTeams> {
  static readonly acquire = Effect.gen(function* acquireUsersGrantedTeams() {
    const graphQL = yield* GraphQLTransport;
    const users = yield* UsersCatalog;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.flatMap(users.resource, resource =>
        Effect.acquireRelease(
          Effect.sync(() => new UsersGrantedTeamsResource(graphQL, resource)),
          grants => Effect.sync(grants.releaseListeners),
        ),
      ).pipe(Scope.provide(scope)),
    );
  });

  private readonly onUserDeleted = (key: ResourceKeySimple<string>) => this.delete(key);
  private readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    usersResource: UsersResource,
  ) {
    super();

    const stopSync = this.sync(usersResource);
    usersResource.onItemDelete.addHandler(this.onUserDeleted);
    this.releaseListeners = () => {
      usersResource.onItemDelete.removeHandler(this.onUserDeleted);
      stopSync();
    };
  }

  protected async loader(originalKey: ResourceKey<string>): Promise<Map<string, UserGrantedTeams>> {
    if (this.aliases.isAlias(originalKey, CachedMapAllKey)) {
      throw new Error('Loading all users is prohibited');
    }

    const keys = resourceKeyList<string>([]);
    const grants: UserGrantedTeams[] = [];

    await ResourceKeyUtils.forEachAsync(originalKey, async key => {
      if (isResourceAlias(key)) {
        return;
      }

      const { user } = await this.graphQLService.sdk.getUserGrantedTeams({ userId: key });
      keys.push(key);
      grants.push(user.grantedTeamsInfo);
    });

    this.set(keys, grants);

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class UsersGrantedTeams extends Context.Service<UsersGrantedTeams, { readonly resource: Effect.Effect<UsersGrantedTeamsResource> }>()(
  '@cloudbeaver/core-authentication/UsersGrantedTeams',
) {
  static readonly layer = Layer.effect(
    UsersGrantedTeams,
    Effect.map(UsersGrantedTeamsResource.acquire, resource => UsersGrantedTeams.of({ resource })),
  );
}
