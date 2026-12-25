/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import type { TLocalizationToken } from '@cloudbeaver/core-localization';

export const DEFAULT_USER_STATUS = 'all';

type EnabledStatusType = 'true' | 'false' | typeof DEFAULT_USER_STATUS;

interface IStatus {
  label: TLocalizationToken;
  value: EnabledStatusType;
}

export const USER_STATUSES: IStatus[] = [
  {
    label: 'authentication_administration_users_filters_status_all',
    value: DEFAULT_USER_STATUS,
  },
  {
    label: 'authentication_administration_users_filters_status_enabled',
    value: 'true',
  },
  {
    label: 'authentication_administration_users_filters_status_disabled',
    value: 'false',
  },
];

export interface IUserFilters {
  search: string;
  roles: string[];
  status: EnabledStatusType;
  readonly searchFilter: string;
  readonly enabledFilter: boolean | undefined;
  readonly roleFilter: string[] | undefined;
  isSearching: boolean;
  setSearch: (value: string) => void;
  setRoles: (roles: string[]) => void;
  setStatus: (status: EnabledStatusType) => void;
}

export function useUsersTableFilters(): IUserFilters {
  const filters = useObservableRef<IUserFilters>(
    () => ({
      search: '',
      roles: [],
      status: DEFAULT_USER_STATUS,
      get searchFilter() {
        return this.search.trim().toLowerCase();
      },
      get enabledFilter() {
        return this.status === DEFAULT_USER_STATUS ? undefined : this.status === 'true';
      },
      get roleFilter() {
        return this.roles.length ? this.roles : undefined;
      },
      get isSearching() {
        return this.searchFilter !== '';
      },
      setSearch(value: string) {
        this.search = value;
      },
      setRoles(roles: string[]) {
        this.roles = roles;
      },
      setStatus(status: EnabledStatusType) {
        this.status = status;
      },
    }),
    {
      search: observable.ref,
      roles: observable.ref,
      status: observable.ref,
      searchFilter: computed,
      enabledFilter: computed,
      roleFilter: computed,
      setSearch: action.bound,
      setRoles: action.bound,
      setStatus: action.bound,
    },
    false,
  );

  return filters;
}
