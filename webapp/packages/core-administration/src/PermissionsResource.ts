/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { CachedMapAllKey, CachedMapResource, resourceKeyList } from '@cloudbeaver/core-resource';
import { SessionData, type SessionDataResource } from '@cloudbeaver/core-root';
import { type AdminObjectGrantInfoFragment, type AdminPermissionInfoFragment, type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';

export type PermissionInfo = AdminPermissionInfoFragment;
export type AdminObjectGrantInfo = AdminObjectGrantInfoFragment;

export class PermissionsResource extends CachedMapResource<string, PermissionInfo> {
  constructor(
    private readonly graphQLService: GraphQLService,
    sessionDataResource: SessionDataResource,
  ) {
    super();

    this.releaseListeners = this.sync(
      sessionDataResource,
      () => {},
      () => CachedMapAllKey,
    );
  }

  readonly releaseListeners: () => void;

  protected async loader(): Promise<Map<string, PermissionInfo>> {
    const { permissions } = await this.graphQLService.sdk.getPermissionsList();

    this.replace(resourceKeyList(permissions.map(permission => permission.id)), permissions);

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class AdministrationPermissionCatalog extends Context.Service<AdministrationPermissionCatalog, Effect.Effect<PermissionsResource>>()(
  '@cloudbeaver/core-administration/AdministrationPermissionCatalog',
) {
  static readonly layer = Layer.effect(
    AdministrationPermissionCatalog,
    Effect.gen(function* makeAdministrationPermissionCatalog() {
      const graphQL = yield* GraphQLTransport;
      const session = yield* SessionData;

      const scope = yield* Effect.scope;
      return yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new PermissionsResource(graphQL, session)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));
    }),
  );
}
