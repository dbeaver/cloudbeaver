/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { type Ref, useCallback, useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { reaction } from 'mobx';

import { Checkbox, Link, Placeholder, s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { AdminUserOrderField, type AdminUserInfoFragment } from '@cloudbeaver/core-sdk';
import { UsersResource } from '@cloudbeaver/core-authentication';
import { NotificationService } from '@cloudbeaver/core-events';
import {
  ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT,
  ADMINISTRATION_TABLE_DEFAULT_NAME_COLUMN_WIDTH,
  ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT,
  AdministrationTable,
  AdministrationTableStyles,
  type IAdministrationTableColumn,
} from '@cloudbeaver/core-administration';
import { DataGrid, type DataGridRef, useCellCopy, useCreateGridReactiveValue } from '@cloudbeaver/plugin-data-grid';

import { UsersTableOptionsPanelService } from './UsersTableOptionsPanelService.js';
import { UsersAdministrationService } from '../UsersAdministrationService.js';
import { Command } from '@dbeaver/ui-kit';
import { UserTeamsCell } from './UserTeamsCell.js';
import type { IUsersTableSort } from './useUsersTableSort.js';

interface Props {
  ref?: Ref<DataGridRef>;
  users: AdminUserInfoFragment[];
  isManageable: boolean;
  displayAuthRole: boolean;
  sort: IUsersTableSort;
  onLoadMore?: () => void;
}

const ID_COLUMN = { key: 'id', label: 'authentication_user_name', width: ADMINISTRATION_TABLE_DEFAULT_NAME_COLUMN_WIDTH };
const ROLE_COLUMN = { key: 'role', label: 'authentication_user_role' };
const TEAM_COLUMN = { key: 'team', label: 'authentication_user_team' };
const ENABLED_COLUMN = { key: 'enabled', label: 'authentication_user_enabled' };
const AUTH_COLUMN = { key: 'auth', label: 'authentication_administration_user_auth_methods' };
const LAST_LOGIN_COLUMN = { key: 'lastLogin', label: 'plugin_authentication_administration_user_last_login' };

const COLUMNS: IAdministrationTableColumn[] = [ID_COLUMN, TEAM_COLUMN, AUTH_COLUMN, LAST_LOGIN_COLUMN, ENABLED_COLUMN];

const SORT_FIELDS: Readonly<Record<string, AdminUserOrderField>> = {
  [ID_COLUMN.key]: AdminUserOrderField.UserId,
  [ROLE_COLUMN.key]: AdminUserOrderField.AuthRole,
  [ENABLED_COLUMN.key]: AdminUserOrderField.Enabled,
  [LAST_LOGIN_COLUMN.key]: AdminUserOrderField.LastLogin,
};

export const UsersTable = observer<Props>(function UsersTable({ ref, users, isManageable, displayAuthRole, sort, onLoadMore }) {
  const translate = useTranslate();
  const styles = useS(AdministrationTableStyles);
  const cellCopy = useCellCopy();
  const notificationService = useService(NotificationService);
  const usersTableOptionsPanelService = useService(UsersTableOptionsPanelService);
  const usersAdministrationService = useService(UsersAdministrationService);
  const usersResource = useService(UsersResource);

  const columns = useMemo(() => {
    if (displayAuthRole) {
      const result = [...COLUMNS];
      const teamIndex = COLUMNS.findIndex(column => column.key === TEAM_COLUMN.key);

      result.splice(teamIndex + 1, 0, ROLE_COLUMN);

      return result;
    }

    return COLUMNS;
  }, [displayAuthRole]);

  const enableUser = useCallback(
    async (userId: AdminUserInfoFragment['userId'], enabled: boolean) => {
      try {
        await usersResource.enableUser(userId, enabled);
      } catch (error: any) {
        notificationService.logException(error);
      }
    },
    [usersResource, notificationService],
  );

  const columnsCount = useCreateGridReactiveValue(() => columns.length, null, [columns]);
  const rowsCount = useCreateGridReactiveValue(
    () => users.length,
    onValueChange => reaction(() => users.length, onValueChange),
    [users],
  );

  function getCell(rowIdx: number, colIdx: number) {
    const row = users[rowIdx];
    const column = columns[colIdx];

    if (!row || !column) {
      return null;
    }

    if (column.key === ID_COLUMN.key) {
      return (
        <Command
          render={<div />}
          tabIndex={0}
          title={row.userId}
          className="tw:flex tw:cursor-pointer tw:items-center tw:gap-2 tw:outline-none!"
          onClick={() => usersTableOptionsPanelService.open(row.userId)}
        >
          <Link truncate>{row.userId}</Link>
        </Command>
      );
    }

    if (column.key === ROLE_COLUMN.key) {
      const role = row.authRole ?? '';
      return <span title={role}>{role}</span>;
    }

    if (column.key === TEAM_COLUMN.key) {
      return <UserTeamsCell teams={row.grantedTeams} />;
    }

    if (column.key === ENABLED_COLUMN.key) {
      const isActive = usersResource.isActiveUser(row.userId);
      const disabled = isActive || !isManageable;
      const title = isActive ? translate('administration_teams_team_granted_users_permission_denied') : undefined;

      return (
        <Checkbox
          className="tw:flex tw:w-full tw:h-full tw:items-center tw:justify-center"
          aria-label={translate('authentication_user_enabled')}
          tabIndex={0}
          title={title}
          checked={row.enabled}
          disabled={disabled}
          onChange={() => enableUser(row.userId, !row.enabled)}
        />
      );
    }

    if (column.key === AUTH_COLUMN.key) {
      return (
        <div className="tw:flex tw:gap-2 tw:items-center">
          <Placeholder container={usersAdministrationService.userDetailsInfoPlaceholder} user={row} />
        </div>
      );
    }

    if (column.key === LAST_LOGIN_COLUMN.key) {
      const lastLoginFullTime = row.lastLoginTime ? new Date(row.lastLoginTime).toLocaleString() : '-';
      const lastLoginDate = row.lastLoginTime ? new Date(row.lastLoginTime).toLocaleDateString() : '-';

      return <span title={lastLoginFullTime}>{lastLoginDate}</span>;
    }

    return null;
  }

  const cell = useCreateGridReactiveValue(getCell, (onValueChange, rowIdx, colIdx) => reaction(() => getCell(rowIdx, colIdx), onValueChange), [
    columns,
    users,
    usersResource,
    usersTableOptionsPanelService,
    usersAdministrationService,
    enableUser,
  ]);

  function getHeaderText(colIdx: number) {
    return translate(columns[colIdx]?.label) ?? '';
  }

  function getHeaderElement(colIdx: number) {
    if (columns[colIdx]?.key === ENABLED_COLUMN.key) {
      return <div className="tw:text-center">{getHeaderText(colIdx)}</div>;
    }

    return getHeaderText(colIdx);
  }

  const headerElement = useCreateGridReactiveValue(
    getHeaderElement,
    (onValueChange, colIdx) => reaction(() => getHeaderElement(colIdx), onValueChange),
    [columns, translate],
  );

  const headerText = useCreateGridReactiveValue(getHeaderText, (onValueChange, colIdx) => reaction(() => getHeaderText(colIdx), onValueChange), [
    columns,
    translate,
  ]);

  const columnSortable = useCreateGridReactiveValue((colIdx: number) => !!SORT_FIELDS[columns[colIdx]?.key ?? ''], null, [columns]);

  function getColumnSortingState(colIdx: number) {
    return SORT_FIELDS[columns[colIdx]?.key ?? ''] === sort.field ? sort.order : null;
  }

  const columnSortingState = useCreateGridReactiveValue(
    getColumnSortingState,
    (onValueChange, colIdx) => reaction(() => getColumnSortingState(colIdx), onValueChange),
    [sort, columns],
  );

  function handleSort(colIdx: number, order: 'asc' | 'desc' | null) {
    const field = SORT_FIELDS[columns[colIdx]?.key ?? ''];

    if (field) {
      sort.setSort(field, order);
    }
  }

  return (
    <AdministrationTable>
      <DataGrid
        ref={ref}
        columnCount={columnsCount}
        rowCount={rowsCount}
        getHeaderResizable={() => true}
        getHeaderHeight={() => ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT}
        getRowHeight={() => ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT}
        getHeaderWidth={colIdx => columns[colIdx]?.width ?? 'auto'}
        getHeaderPinned={colIdx => colIdx <= 0}
        headerText={headerText}
        headerElement={headerElement}
        cell={cell}
        columnSortable={columnSortable}
        columnSortingState={columnSortingState}
        className={s(styles, { table: true })}
        onScrollToBottom={onLoadMore}
        onColumnSort={handleSort}
        onCellKeyDown={cellCopy.handleKeyDown}
      />
    </AdministrationTable>
  );
});
