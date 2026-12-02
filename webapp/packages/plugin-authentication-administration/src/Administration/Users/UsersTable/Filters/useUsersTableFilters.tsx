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

type EnabledStatusType = 'true' | 'false' | 'all';

interface IStatus {
  label: TLocalizationToken;
  value: EnabledStatusType;
}

export const USER_STATUSES: IStatus[] = [
  {
    label: 'authentication_administration_users_filters_status_enabled',
    value: 'true',
  },
  {
    label: 'authentication_administration_users_filters_status_disabled',
    value: 'false',
  },
  {
    label: 'authentication_administration_users_filters_status_all',
    value: 'all',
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
  addRole: (role: string) => void;
  removeRole: (role: string) => void;
  setStatus: (status: EnabledStatusType) => void;
}

export function useUsersTableFilters(): IUserFilters {
  const filters = useObservableRef<IUserFilters>(
    () => ({
      search: '',
      roles: [],
      status: 'all',
      get searchFilter() {
        return this.search.trim().toLowerCase();
      },
      get enabledFilter() {
        return this.status === 'all' ? undefined : this.status === 'true';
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
      addRole(role: string) {
        if (!this.roles.includes(role)) {
          this.roles = [...this.roles, role];
        }
      },
      removeRole(role: string) {
        this.roles = this.roles.filter(value => value !== role);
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
      addRole: action.bound,
      removeRole: action.bound,
      setStatus: action.bound,
    },
    false,
  );

  return filters;
}
