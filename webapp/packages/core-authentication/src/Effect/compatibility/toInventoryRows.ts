/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { createTeam, getAdminUserInfo } from '@cloudbeaver/core-sdk/effect/authentication';

import type { TeamInfo } from '../../TeamsResource.js';
import type { AdminUser } from '../../UsersResource.js';

export function toInventoryUser(user: getAdminUserInfo.Result['user']): AdminUser {
  return {
    ...user,
    grantedTeams: [...user.grantedTeams],
    linkedAuthProviders: [...user.linkedAuthProviders],
    origins: user.origins.map(origin => ({ ...origin })),
  } as AdminUser;
}

export function toInventoryTeam(team: createTeam.Result['team']): TeamInfo {
  return { ...team, teamPermissions: [...team.teamPermissions] } as TeamInfo;
}
