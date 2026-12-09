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

export const USER_TEAM_ROLE_SUPERVISOR = 'Supervisor';

export class TeamRolesResource extends CachedDataResource<string[]> {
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

  async assignTeamRoleToUser(userId: string, teamId: string, teamRole: string | null) {
    const { result } = await this.graphQLService.sdk.updateUserTeamRole({
      userId,
      teamId,
      teamRole: teamRole ?? undefined,
    });

    return result;
  }

  protected async loader(): Promise<string[]> {
    const { roles } = await this.graphQLService.sdk.getTeamRoles();
    return roles;
  }
}

export class TeamRoleCatalog extends Context.Service<TeamRoleCatalog, { readonly resource: Effect.Effect<TeamRolesResource> }>()(
  '@cloudbeaver/core-authentication/TeamRoleCatalog',
) {
  static readonly layer = Layer.effect(
    TeamRoleCatalog,
    Effect.gen(function* makeTeamRoleCatalog() {
      const graphQL = yield* GraphQLTransport;
      const permissions = yield* SessionPermissions;
      const scope = yield* Effect.scope;
      const resource = yield* Effect.cached(Effect.acquireRelease(
        Effect.sync(() => new TeamRolesResource(graphQL, permissions)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));

      return TeamRoleCatalog.of({ resource });
    }),
  );
}
