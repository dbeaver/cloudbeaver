/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import type { TLocalizationToken } from '@cloudbeaver/core-localization';

export const DEFAULT_USER_STATUS = 'all';
export const DEFAULT_USER_ROLE = 'all';
export const USER_ROLE_ALL = DEFAULT_USER_ROLE;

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
  role: string;
  status: EnabledStatusType;
  isSearching: boolean;
  setSearch: (value: string) => void;
  setRole: (role: string) => void;
  setStatus: (status: EnabledStatusType) => void;
}

export function useUsersTableFilters(): IUserFilters {
  return useObservableRef<IUserFilters>(
    () => ({
      search: '',
      role: DEFAULT_USER_ROLE,
      status: DEFAULT_USER_STATUS,
      get isSearching() {
        return this.search.trim() !== '';
      },
      setSearch(value: string) {
        this.search = value;
      },
      setRole(role: string) {
        this.role = role;
      },
      setStatus(status: EnabledStatusType) {
        this.status = status;
      },
    }),
    {
      search: observable.ref,
      role: observable.ref,
      status: observable.ref,
      setSearch: action.bound,
      setRole: action.bound,
      setStatus: action.bound,
    },
    false,
  );
}
