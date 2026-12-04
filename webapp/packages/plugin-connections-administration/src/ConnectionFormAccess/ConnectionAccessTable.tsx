/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { withAdministrationLoading } from '@cloudbeaver/core-administration/loading';
import { observer } from 'mobx-react-lite';

import { Alert, StaticImage, useAutoLoad, useResource, useTranslate } from '@cloudbeaver/core-blocks';
import { useTab, type TabContainerPanelComponent } from '@cloudbeaver/core-ui';
import { ConnectionSectionWrapper, getConnectionFormOptionsPart, type IConnectionFormProps } from '@cloudbeaver/plugin-connections';
import { CachedMapAllKey, CachedResourceOffsetPageListKey } from '@cloudbeaver/core-resource';
import {
  compareGrantSubjectsByLastLogin,
  compareGrantSubjectsByName,
  TeamsResource,
  UsersResource,
  UsersResourceFilterKey,
  type AdminUser,
  type TeamInfo,
} from '@cloudbeaver/core-authentication';
import { ConnectionInfoOriginResource, ConnectionInfoResource, createConnectionParam, isCloudConnection } from '@cloudbeaver/core-connections';
import { GrantManagementTable, type IGrantManagementTableColumn } from '@cloudbeaver/plugin-data-grid';
import { GrantManagementTableSkeleton } from '@cloudbeaver/plugin-data-grid/loading';

import { getConnectionFormAccessPart } from './getConnectionFormAccessPart.js';

const NAME_COLUMN: IGrantManagementTableColumn<AdminUser | TeamInfo> = {
  key: 'name',
  label: 'connections_connection_access_user_or_team_name',
  compare: compareGrantSubjectsByName,
};

const DESCRIPTION_COLUMN: IGrantManagementTableColumn<AdminUser | TeamInfo> = { key: 'description', label: 'connections_connection_description' };
const LAST_LOGIN_COLUMN: IGrantManagementTableColumn<AdminUser | TeamInfo> = {
  key: 'lastLogin',
  label: 'plugin_connections_administration_user_last_login',
  compare: compareGrantSubjectsByLastLogin,
};

const COLUMNS: IGrantManagementTableColumn<AdminUser | TeamInfo>[] = [NAME_COLUMN, DESCRIPTION_COLUMN, LAST_LOGIN_COLUMN];

const ConnectionAccessTableContent: TabContainerPanelComponent<IConnectionFormProps> = observer(function ConnectionAccessTableContent({
  tabId,
  formState,
}) {
  const translate = useTranslate();
  const { selected } = useTab(tabId);
  const accessPart = getConnectionFormAccessPart(formState);

  useAutoLoad(ConnectionAccessTableContent, accessPart, selected);

  const userLoader = useResource(
    ConnectionAccessTableContent,
    UsersResource,
    CachedResourceOffsetPageListKey(0, 1000).setParent(UsersResourceFilterKey()),
    {
      active: selected,
    },
  );

  const teamLoader = useResource(ConnectionAccessTableContent, TeamsResource, CachedMapAllKey, { active: selected });

  const optionsPart = getConnectionFormOptionsPart(formState);
  const connectionParam =
    optionsPart.state.connectionId !== undefined ? createConnectionParam(formState.state.projectId, optionsPart.state.connectionId) : null;

  const connectionInfoResource = useResource(ConnectionAccessTableContent, ConnectionInfoResource, connectionParam, {
    active: selected,
  });

  const originInfoResource = useResource(ConnectionAccessTableContent, ConnectionInfoOriginResource, connectionParam, {
    active: selected,
  });

  if (!selected) {
    return null;
  }

  const connectionInfo = connectionInfoResource.data;
  const originInfo = originInfoResource.data;

  const cloud = connectionInfo && originInfo?.origin ? isCloudConnection(originInfo.origin) : false;

  if (cloud) {
    return (
      <div className="tw:flex tw:flex-1 tw:overflow-auto">
        <ConnectionSectionWrapper>
          <Alert className="tw:h-max">{translate('cloud_connections_access_placeholder')}</Alert>
        </ConnectionSectionWrapper>
      </div>
    );
  }

  const users = userLoader.data as AdminUser[];
  const teams = teamLoader.data as TeamInfo[];
  const items: Array<AdminUser | TeamInfo> = [...users, ...teams];

  function isGranted(item: AdminUser | TeamInfo) {
    const id = 'teamId' in item ? item.teamId : item.userId;
    return accessPart.state.includes(id);
  }

  function isEdited(item: AdminUser | TeamInfo) {
    const id = 'teamId' in item ? item.teamId : item.userId;
    const initial = accessPart.initialState.includes(id);
    const current = accessPart.state.includes(id);

    return initial !== current;
  }

  function getCell(item: AdminUser | TeamInfo, colKey: string) {
    const isTeam = 'teamId' in item;
    const name = isTeam ? item.teamName : item.userId;

    if (colKey === NAME_COLUMN.key) {
      return (
        <div className="tw:flex tw:items-center tw:gap-2">
          <StaticImage className="tw:w-4" icon={isTeam ? '/icons/team.svg' : '/icons/user.svg'} />
          <span className="tw:truncate" title={name}>
            {name ?? ''}
          </span>
        </div>
      );
    }

    if (colKey === DESCRIPTION_COLUMN.key) {
      const description = isTeam ? item.description : '';
      return (
        <span className="tw:truncate" title={description}>
          {description}
        </span>
      );
    }

    if (colKey === LAST_LOGIN_COLUMN.key && !isTeam) {
      const lastLoginFullTime = item.lastLoginTime ? new Date(item.lastLoginTime).toLocaleString() : '-';
      const lastLoginDate = item.lastLoginTime ? new Date(item.lastLoginTime).toLocaleDateString() : '-';

      return <span title={lastLoginFullTime}>{lastLoginDate}</span>;
    }

    return null;
  }

  function isVisible(item: AdminUser | TeamInfo, filter: string) {
    const isTeam = 'teamId' in item;
    const name = isTeam ? item.teamName : item.userId;
    const match = !!name?.toLowerCase().includes(filter.toLowerCase());

    if (isTeam) {
      return item.teamId !== 'admin' && match;
    }

    return item.enabled && match;
  }

  return (
    <div className="tw:flex tw:flex-1 tw:overflow-auto">
      <ConnectionSectionWrapper>
        <GrantManagementTable
          items={items}
          columns={COLUMNS}
          getItemId={item => ('teamId' in item ? item.teamId : item.userId)}
          isGranted={isGranted}
          isEdited={isEdited}
          getCell={getCell}
          isVisible={isVisible}
          disabled={formState.isDisabled}
          onGrant={accessPart.grant}
          onRevoke={accessPart.revoke}
        />
      </ConnectionSectionWrapper>
    </div>
  );
});

export const ConnectionAccessTable = withAdministrationLoading(
  <div className="tw:flex tw:flex-1 tw:overflow-auto">
    <ConnectionSectionWrapper>
      <GrantManagementTableSkeleton />
    </ConnectionSectionWrapper>
  </div>,
  ConnectionAccessTableContent,
);
