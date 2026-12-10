/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, observable } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';

import { DEFAULT_USER_ROLE, DEFAULT_USER_STATUS, type IUserFilters } from './useUsersTableFilters.js';

export function useUsersTableFiltersDraft(filters: IUserFilters) {
  return useObservableRef(
    () => ({
      status: filters.status,
      role: filters.role,
      syncFromFilters() {
        this.status = this.filters.status;
        this.role = this.filters.role;
      },
      setStatus(status: IUserFilters['status']) {
        this.status = status;
      },
      setRole(role: string) {
        this.role = role;
      },
      reset() {
        this.status = DEFAULT_USER_STATUS;
        this.role = DEFAULT_USER_ROLE;
      },
      apply() {
        this.filters.setStatus(this.status);
        this.filters.setRole(this.role);
      },
    }),
    {
      filters: observable.ref,
      status: observable.ref,
      role: observable.ref,
      syncFromFilters: action.bound,
      setStatus: action.bound,
      setRole: action.bound,
      reset: action.bound,
      apply: action.bound,
    },
    { filters },
  );
}
