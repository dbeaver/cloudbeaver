/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  useAuthenticationAdministration,
  Alert,
  Checkbox,
  StaticImage,
  useAdminRoleList,
  useAdminUserPicker,
  useAutoLoad,
  useAdminTeams,
  useServerConfig,
  useTranslate,
} from '@cloudbeaver/core-blocks';

import { useMemo } from 'react';
import { computed } from 'mobx';
import { observer } from 'mobx-react-lite';

import { useTab, useTabState, type TabContainerPanelComponent } from '@cloudbeaver/core-ui';

import { GrantManagementTable, type IGrantManagementTableColumn } from '@cloudbeaver/plugin-data-grid';
import { EAdminPermission } from '@cloudbeaver/core-root';
import { compareUsersById, compareUsersByLastLogin, USER_TEAM_ROLE_SUPERVISOR, type AdminUser } from '@cloudbeaver/core-authentication';

import type { TeamFormProps } from '../TeamsAdministrationFormService.js';
import type { GrantedUsersFormPart } from './GrantedUsersFormPart.js';
import { TeamGrantSource } from '../../../TeamGrantSource.js';

const USER_ID_COLUMN: IGrantManagementTableColumn<AdminUser> = {
  key: 'userId',
  label: 'administration_teams_team_granted_users_user_id',
  compare: compareUsersById,
};

const LAST_LOGIN_COLUMN: IGrantManagementTableColumn<AdminUser> = {
  key: 'lastLogin',
  label: 'plugin_authentication_administration_user_last_login',
  compare: compareUsersByLastLogin,
};

const TEAM_ROLE_COLUMN_KEY = 'teamRole';
const GRANT_TYPE_COLUMN: IGrantManagementTableColumn<AdminUser> = {
  key: 'grantType',
  label: 'authentication_administration_user_connections_access_granted_by',
};

const COLUMNS: IGrantManagementTableColumn<AdminUser>[] = [USER_ID_COLUMN, LAST_LOGIN_COLUMN, GRANT_TYPE_COLUMN];

export const GrantedUsersTable: TabContainerPanelComponent<TeamFormProps> = observer(function GrantedUsersTable({ tabId, formState }) {
  const translate = useTranslate();
  const tabState = useTabState<GrantedUsersFormPart>();

  const { selected } = useTab(tabId);

  const serverConfigResource = useServerConfig(selected);
  const isDefaultTeam = formState.state.teamId === serverConfigResource.data?.defaultUserTeam;

  const active = selected && !isDefaultTeam;
  const teamRoles = useAdminRoleList('team', active);
  const teams = useAdminTeams(active);
  const users = useAdminUserPicker(active);
  const usersResource = useAuthenticationAdministration().users;

  const grantedUsersIdsMap = useMemo(() => computed(() => new Map(tabState.state.grantedUsers.map(user => [user.userId, user]))), [tabState]).get();

  useAutoLoad(GrantedUsersTable, tabState, active);

  if (!selected) {
    return null;
  }

  if (isDefaultTeam) {
    return <Alert className="tw:h-max">{translate('plugin_authentication_administration_team_default_users_tooltip')}</Alert>;
  }

  function isGranted(user: AdminUser) {
    return tabState.state.grantedUsers.some(u => u.userId === user.userId);
  }

  function isEdited(user: AdminUser) {
    const initial = tabState.initialState.grantedUsers.find(grantedUser => grantedUser.userId === user.userId);
    const current = tabState.state.grantedUsers.find(grantedUser => grantedUser.userId === user.userId);

    return !initial !== !current || initial?.teamRole !== current?.teamRole;
  }

  function isManageable(user: AdminUser) {
    if (serverConfigResource.data?.distributed || !usersResource.isActiveUser(user.userId)) {
      return true;
    }

    const teamId = formState.state.teamId;

    if (!teamId || !user.grantedTeams.includes(teamId)) {
      return true;
    }

    const currentTeam = teams.find(team => team.teamId === teamId);

    if (!currentTeam) {
      return false;
    }

    const grantedTeams = new Set(user.grantedTeams);
    const adminTeamsCount = teams.filter(team => grantedTeams.has(team.teamId) && team.teamPermissions.includes(EAdminPermission.admin)).length;

    return !currentTeam.teamPermissions.includes(EAdminPermission.admin) || adminTeamsCount > 1;
  }

  function getTeamRoleRank(user: AdminUser) {
    const granted = grantedUsersIdsMap.get(user.userId);

    if (!granted) {
      return 0;
    }

    return granted.teamRole === USER_TEAM_ROLE_SUPERVISOR ? 2 : 1;
  }

  const columns = [...COLUMNS];

  if (teamRoles().length > 0) {
    columns.push({
      key: TEAM_ROLE_COLUMN_KEY,
      label: 'plugin_authentication_administration_team_user_team_role_supervisor',
      compare: (a, b) => getTeamRoleRank(a) - getTeamRoleRank(b),
    });
  }

  function getCell(user: AdminUser, colKey: string) {
    if (colKey === USER_ID_COLUMN.key) {
      const isMe = usersResource.isActiveUser(user.userId);

      let name = user.userId;
      let title = user.userId;

      if (isMe) {
        name += ` (${translate('ui_you')})`;
      }

      if (!isManageable(user)) {
        title += ` - ${translate('administration_teams_team_granted_users_only_admin_team')}`;
      }

      return (
        <div title={title} className="tw:font-medium tw:flex tw:items-center tw:gap-2">
          <StaticImage className="tw:w-4" icon="/icons/user.svg" />
          <span className="tw:truncate">{name}</span>
        </div>
      );
    }

    if (colKey === GRANT_TYPE_COLUMN.key) {
      return <TeamGrantSource grant={grantedUsersIdsMap.get(user.userId)} />;
    }

    if (colKey === LAST_LOGIN_COLUMN.key) {
      const lastLoginFullTime = user.lastLoginTime ? new Date(user.lastLoginTime).toLocaleString() : '-';
      const lastLoginDate = user.lastLoginTime ? new Date(user.lastLoginTime).toLocaleDateString() : '-';

      return <span title={lastLoginFullTime}>{lastLoginDate}</span>;
    }

    if (colKey === TEAM_ROLE_COLUMN_KEY) {
      const granted = tabState.state.grantedUsers.find(grantedUser => grantedUser.userId === user.userId);

      if (granted) {
        return (
          <Checkbox
            className="tw:flex tw:justify-center"
            title={translate('plugin_authentication_administration_team_user_team_role_supervisor_description')}
            checked={granted?.teamRole === USER_TEAM_ROLE_SUPERVISOR}
            onChange={value => tabState.assignTeamRole(user.userId, value ? USER_TEAM_ROLE_SUPERVISOR : null)}
          />
        );
      }

      return <span className="tw:flex tw:justify-center">-</span>;
    }

    return null;
  }

  const items = users.filter(user => user.enabled).sort(compareUsersById);

  return (
    <GrantManagementTable
      items={items}
      columns={columns}
      getItemId={item => item.userId}
      isGranted={isGranted}
      isEdited={isEdited}
      isVisible={(user, filter) => user.userId.toLowerCase().includes(filter.toLowerCase())}
      isManageable={isManageable}
      getCell={getCell}
      disabled={formState.isDisabled}
      onGrant={tabState.grant}
      onRevoke={tabState.revoke}
    />
  );
});
