/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CachedDataResource } from '@cloudbeaver/core-resource';
import { EAdminPermission, SessionPermissionsResource } from '@cloudbeaver/core-root';
import { GraphQLService } from '@cloudbeaver/core-sdk';

export const USER_TEAM_ROLE_SUPERVISOR = 'Supervisor';

export class TeamRolesResource extends CachedDataResource<string[]> {
  static readonly inject = [GraphQLService, SessionPermissionsResource] as const;

  constructor(
    private readonly graphQLService: GraphQLService,
    sessionPermissionsResource: SessionPermissionsResource,
  ) {
    super(() => []);

    sessionPermissionsResource.require(this, EAdminPermission.admin).outdateResource(this);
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
