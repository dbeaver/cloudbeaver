/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ADMINISTRATION_TABLE_DEFAULT_NAME_COLUMN_WIDTH, type IAdministrationTableColumn } from '@cloudbeaver/core-administration';

export const ID_COLUMN = { key: 'id', label: 'authentication_user_name', width: ADMINISTRATION_TABLE_DEFAULT_NAME_COLUMN_WIDTH };
export const ROLE_COLUMN = { key: 'role', label: 'authentication_user_role' };
export const TEAM_COLUMN = { key: 'team', label: 'authentication_user_team' };
export const ENABLED_COLUMN = { key: 'enabled', label: 'authentication_user_enabled' };
export const AUTH_COLUMN = { key: 'auth', label: 'authentication_administration_user_auth_methods' };
export const LAST_LOGIN_COLUMN = { key: 'lastLogin', label: 'plugin_authentication_administration_user_last_login' };

const USERS_TABLE_COLUMNS: IAdministrationTableColumn[] = [ID_COLUMN, TEAM_COLUMN, AUTH_COLUMN, LAST_LOGIN_COLUMN, ENABLED_COLUMN];

const USERS_TABLE_COLUMNS_WITH_ROLE: IAdministrationTableColumn[] = [
  ID_COLUMN,
  TEAM_COLUMN,
  ROLE_COLUMN,
  AUTH_COLUMN,
  LAST_LOGIN_COLUMN,
  ENABLED_COLUMN,
];

export function getUsersTableColumns(displayAuthRole: boolean): IAdministrationTableColumn[] {
  return displayAuthRole ? USERS_TABLE_COLUMNS_WITH_ROLE : USERS_TABLE_COLUMNS;
}
