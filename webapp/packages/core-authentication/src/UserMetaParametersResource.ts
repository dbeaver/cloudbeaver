/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { ExecutorInterrupter } from '@cloudbeaver/core-executor';
import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type SessionResource, SessionStateResource } from '@cloudbeaver/core-root';
import { type GraphQLService, GraphQLTransport, type UserConnectionAuthPropertiesFragment } from '@cloudbeaver/core-sdk';

import { ActiveUser, type UserInfoResource } from './UserInfoResource.js';

export type UserMetaParameter = UserConnectionAuthPropertiesFragment;

export interface IUserMetaParameterOptions {
  id: string;
  displayName: string;
  description?: string;
  required: boolean;
}

export class UserMetaParametersResource extends CachedDataResource<UserMetaParameter[]> {
  readonly releaseListeners: () => void;
  constructor(
    private readonly graphQLService: GraphQLService,
    sessionResource: SessionResource,
    userInfoResource: UserInfoResource,
  ) {
    super(() => []);

    const stopSync = this.sync(
      sessionResource,
      () => {},
      () => {},
    );

    const stopPreload = this.subscribePreload(userInfoResource, () => undefined);
    const stopGuard = this.subscribeBeforeLoad(ExecutorInterrupter.interrupter(() => userInfoResource.data === null));
    this.releaseListeners = () => {
      stopGuard();
      stopPreload();
      stopSync();
    };
  }

  async add(options: IUserMetaParameterOptions): Promise<UserMetaParameter> {
    const { parameter } = await this.graphQLService.sdk.setUserMetaParameter(options);

    this.data.push(parameter);

    this.dataUpdate();

    return parameter;
  }

  async delete(id: string): Promise<void> {
    await this.graphQLService.sdk.deleteUserMetaParameter({ id });

    const index = this.data.findIndex(property => property.id === id);

    if (index > -1) {
      this.data.splice(index, 1);
    }

    this.dataUpdate();
  }

  protected async loader(): Promise<UserMetaParameter[]> {
    const { properties } = await this.graphQLService.sdk.getUserProfileProperties();

    return properties;
  }
}

export class UserMetaParametersData extends Context.Service<UserMetaParametersData, { readonly resource: Effect.Effect<UserMetaParametersResource> }>()(
  '@cloudbeaver/core-authentication/UserMetaParametersData',
) {
  static readonly layer = Layer.effect(
    UserMetaParametersData,
    Effect.gen(function* makeUserMetaParametersData() {
      const graphQL = yield* GraphQLTransport;
      const session = yield* SessionStateResource;
      const user = yield* ActiveUser;
      const scope = yield* Effect.scope;
      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new UserMetaParametersResource(graphQL, session, user)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));

      return UserMetaParametersData.of({ resource });
    }),
  );
}
