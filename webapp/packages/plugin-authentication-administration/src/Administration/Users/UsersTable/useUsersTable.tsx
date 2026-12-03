/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 */
import { computed, observable } from 'mobx';

import { type AdminUser, UsersResource, UsersResourceListKey } from '@cloudbeaver/core-authentication';
import { useObservableRef, useOffsetPagination, useResource } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { isArraysEqual } from '@cloudbeaver/core-utils';
import { isDefined } from '@dbeaver/js-helpers';

import type { IUserFilters } from './Filters/useUsersTableFilters.js';
import type { IUsersTableSort } from './useUsersTableSort.js';

interface State {
  readonly users: AdminUser[];
  readonly loading: boolean;
  readonly viewKey: string;
  loadMore(): void;
  update(): Promise<void>;
}

export function useUsersTable(filters: IUserFilters, sort: IUsersTableSort): State {
  const notificationService = useService(NotificationService);
  const key = UsersResourceListKey({
    filter: { userIdMask: filters.searchFilter, enabledState: filters.enabledFilter, authRoles: filters.roleFilter },
    order: { field: sort.field, ascending: sort.order === 'asc' },
  });

  const pagination = useOffsetPagination(UsersResource, { key });
  const loader = useResource(useUsersTable, UsersResource, pagination.currentPage);
  const state = useObservableRef(
    () => ({
      get users() {
        return this.loader.resource.get(this.pagination.allPages).filter(isDefined);
      },
      get loading() {
        return this.loader.isLoading();
      },
      loadMore() {
        if (!this.loading && this.pagination.hasNextPage) {
          this.pagination.loadMore();
        }
      },
      async update() {
        try {
          this.pagination.refresh();
          await this.loader.resource.load(this.pagination.currentPage);
          this.notificationService.logSuccess({ title: 'authentication_administration_tools_refresh_success' });
        } catch (exception: any) {
          this.notificationService.logException(exception, 'authentication_administration_tools_refresh_fail');
        }
      },
    }),
    {
      pagination: observable.ref,
      loader: observable.ref,
      users: computed<AdminUser[]>({ equals: (first, second) => isArraysEqual(first, second, undefined, true) }),
      loading: computed,
      viewKey: observable.ref,
    },
    { pagination, loader, notificationService, viewKey: key.toString() },
    ['loadMore', 'update'],
  );

  return state;
}
