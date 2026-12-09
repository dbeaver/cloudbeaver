/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { CachedMapResource, isResourceAlias, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { EAdminPermission, SessionData, type SessionDataResource, SessionPermissions, type SessionPermissionsResource } from '@cloudbeaver/core-root';
import {
  type AuthProviderConfigurationParametersFragment,
  type GetAuthProviderConfigurationParametersQueryVariables,
  type GraphQLService,
  GraphQLTransport,
} from '@cloudbeaver/core-sdk';

export class AuthConfigurationParametersResource extends CachedMapResource<
  string,
  AuthProviderConfigurationParametersFragment[],
  GetAuthProviderConfigurationParametersQueryVariables
> {
  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly sessionDataResource: SessionDataResource,
    sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super();

    const stopOutdate = this.sessionDataResource.subscribeOutdate(this);
    const stopRequirement = sessionPermissionsResource.subscribeRequirement(this, EAdminPermission.admin);
    this.releaseListeners = () => {
      stopRequirement();
      stopOutdate();
    };
  }

  readonly releaseListeners: () => void;

  protected async loader(key: ResourceKey<string>): Promise<Map<string, AuthProviderConfigurationParametersFragment[]>> {
    if (isResourceAlias(key)) {
      throw new Error('Aliases not supported by this resource.');
    }

    const values: AuthProviderConfigurationParametersFragment[][] = [];
    await ResourceKeyUtils.forEachAsync(key, async key => {
      const { parameters } = await this.graphQLService.sdk.getAuthProviderConfigurationParameters({ providerId: key });

      values.push(parameters);
    });

    this.set(ResourceKeyUtils.toList(key), values);

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class AuthConfigurationParameters extends Context.Service<
  AuthConfigurationParameters,
  { readonly resource: Effect.Effect<AuthConfigurationParametersResource> }
>()('@cloudbeaver/core-authentication/AuthConfigurationParameters') {
  static readonly layer = Layer.effect(
    AuthConfigurationParameters,
    Effect.gen(function* makeAuthConfigurationParameters() {
      const graphQL = yield* GraphQLTransport;
      const session = yield* SessionData;
      const permissions = yield* SessionPermissions;
      const scope = yield* Effect.scope;
      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new AuthConfigurationParametersResource(graphQL, session, permissions)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));

      return AuthConfigurationParameters.of({ resource });
    }),
  );
}
