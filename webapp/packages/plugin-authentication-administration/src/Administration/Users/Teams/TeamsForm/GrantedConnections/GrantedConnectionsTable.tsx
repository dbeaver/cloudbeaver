/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { useTab, useTabState, type TabContainerPanelComponent } from '@cloudbeaver/core-ui';
import {
  compareConnectionsInfo,
  type ConnectionAddress,
  isCloudConnection,
  useDriverCatalogListForSession,
  useProjectConnectionAddresses,
  useProjectConnectionOrigins,
} from '@cloudbeaver/core-connections';
import { Alert, useAutoLoad, useTranslate } from '@cloudbeaver/core-blocks';
import { useProjectDirectory } from '@cloudbeaver/core-projects';
import { EAdminPermission } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { GrantManagementTable, type IGrantManagementTableColumn } from '@cloudbeaver/plugin-data-grid';

import type { TeamFormProps } from '../TeamsAdministrationFormService.js';
import type { GrantedConnectionsFormPart } from './GrantedConnectionsFormPart.js';
import { getTeamOptionsFormPart } from '../Options/getTeamOptionsFormPart.js';
import { GrantedConnectionNameCell } from './GrantedConnectionNameCell.js';

const NAME_COLUMN: IGrantManagementTableColumn = { key: 'name', label: 'connections_connection_name' };
const ADDRESS_COLUMN: IGrantManagementTableColumn = { key: 'address', label: 'connections_connection_address' };

const COLUMNS: IGrantManagementTableColumn[] = [NAME_COLUMN, ADDRESS_COLUMN];

export const GrantedConnectionsTable: TabContainerPanelComponent<TeamFormProps> = observer(function GrantedConnectionsTable({ tabId, formState }) {
  const translate = useTranslate();
  const tabState = useTabState<GrantedConnectionsFormPart>();
  const teamOptionsPart = getTeamOptionsFormPart(formState);
  const { selected } = useTab(tabId);
  const session = useEffectSession();

  useDriverCatalogListForSession(selected ? session : null);
  const projects = useProjectDirectory({ active: selected });

  const loaded = tabState.isLoaded();
  const projectIds = projects
    .readProjects()
    .filter(project => project.global)
    .map(project => project.id);

  const connections = useProjectConnectionAddresses(selected ? projectIds : []);
  const origins = useProjectConnectionOrigins(selected ? projectIds : []);

  useAutoLoad(GrantedConnectionsTable, tabState, selected && !loaded);
  useAutoLoad(GrantedConnectionsTable, teamOptionsPart);

  if (!selected) {
    return null;
  }

  const fullAccess = teamOptionsPart.state.teamPermissions.includes(EAdminPermission.admin);

  if (fullAccess) {
    return <Alert className="tw:h-max">{translate('connections_connection_access_admin_info')}</Alert>;
  }

  function isGranted(connection: ConnectionAddress) {
    return tabState.state.grantedSubjects.includes(connection.id);
  }

  function isEdited(connection: ConnectionAddress) {
    return tabState.initialState.grantedSubjects.includes(connection.id) !== isGranted(connection);
  }

  function getCell(connection: ConnectionAddress, colKey: string) {
    if (colKey === NAME_COLUMN.key) {
      return <GrantedConnectionNameCell connection={connection} />;
    }

    if (colKey === ADDRESS_COLUMN.key) {
      let value = '';

      if (connection.host) {
        value += connection.host;
      }

      if (connection.port) {
        value += `:${connection.port}`;
      }

      return (
        <div title={value} className="tw:text-(--theme-text-hint-on-light) tw:truncate">
          {value}
        </div>
      );
    }

    return null;
  }

  const isCloud = origins.some(connection => isCloudConnection(connection.origin));
  const items = connections
    .filter(connection => {
      const admitted = origins.find(candidate => candidate.id === connection.id && candidate.projectId === connection.projectId);

      return admitted && !isCloudConnection(admitted.origin);
    })
    .sort(compareConnectionsInfo);

  return (
    <div className="tw:flex tw:flex-col tw:gap-4 tw:overflow-auto">
      {isCloud && <Alert>{translate('cloud_connections_access_placeholder')}</Alert>}
      <GrantManagementTable
        items={items}
        columns={COLUMNS}
        getItemId={item => item.id}
        isGranted={isGranted}
        isEdited={isEdited}
        isVisible={(item, filter) => item.name.toLowerCase().includes(filter.toLowerCase())}
        getCell={getCell}
        disabled={formState.isDisabled}
        onGrant={tabState.grant}
        onRevoke={tabState.revoke}
      />
    </div>
  );
});
