/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { EAdminPermission, SessionPermissions, type SessionPermissionsResource } from '@cloudbeaver/core-root';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

export class AuthRolesResource extends CachedDataResource<string[]> {
  readonly releaseListeners: () => void;
  constructor(
    private readonly graphQLService: GraphQLService,
    sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super(() => []);

    const stopRequirement = sessionPermissionsResource.subscribeRequirement(this, EAdminPermission.admin);
    const stopOutdate = sessionPermissionsResource.subscribeOutdate(this);
    this.releaseListeners = () => {
      stopOutdate();
      stopRequirement();
    };
  }

  protected async loader(): Promise<string[]> {
    const { roles } = await this.graphQLService.sdk.getAuthRoles();

    return roles;
  }
}

export class AuthRoleCatalog extends Context.Service<AuthRoleCatalog, { readonly resource: Effect.Effect<AuthRolesResource> }>()(
  '@cloudbeaver/core-authentication/AuthRoleCatalog',
) {
  static readonly layer = Layer.effect(
    AuthRoleCatalog,
    Effect.gen(function* makeAuthRoleCatalog() {
      const graphQL = yield* GraphQLTransport;
      const permissions = yield* SessionPermissions;
      const scope = yield* Effect.scope;
      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new AuthRolesResource(graphQL, permissions)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));

      return AuthRoleCatalog.of({ resource });
    }),
  );
}
