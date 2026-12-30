/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';

import { DEFAULT_USER_STATUS, type IUserFilters } from './useUsersTableFilters.js';

export function useUsersTableFiltersDraft(filters: IUserFilters) {
  return useObservableRef(
    () => ({
      status: filters.status,
      roles: filters.roles,
      syncFromFilters() {
        this.status = this.filters.status;
        this.roles = this.filters.roles;
      },
      setStatus(status: IUserFilters['status']) {
        this.status = status;
      },
      addRole(role: string) {
        if (!this.roles.includes(role)) {
          this.roles = [...this.roles, role];
        }
      },
      removeRole(role: string) {
        this.roles = this.roles.filter(value => value !== role);
      },
      reset() {
        this.status = DEFAULT_USER_STATUS;
        this.roles = [];
      },
      apply() {
        this.filters.setStatus(this.status);
        this.filters.setRoles(this.roles);
      },
    }),
    {
      filters: observable.ref,
      status: observable.ref,
      roles: observable.ref,
      syncFromFilters: action.bound,
      setStatus: action.bound,
      addRole: action.bound,
      removeRole: action.bound,
      reset: action.bound,
      apply: action.bound,
    },
    { filters },
  );
}
