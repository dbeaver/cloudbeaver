/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';

import { type AdminUser, compareUsersById, compareUsersByNewness, UsersResource, UsersResourceFilterKey } from '@cloudbeaver/core-authentication';
import { TableState, useExecutor, useObservableRef, useOffsetPagination, useResource } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { type ILoadableState, isArraysEqual } from '@cloudbeaver/core-utils';
import { isDefined } from '@dbeaver/js-helpers';

import type { IUserFilters } from './Filters/useUsersTableFilters.js';

interface State {
  readonly hasMore: boolean;
  users: AdminUser[];
  loadableState: ILoadableState;
  loadMore(): void;
  update: () => void;
}

export function useUsersTable(filters: IUserFilters): State {
  const searchFilter = filters.search.trim().toLowerCase();
  let enabledStateFilter: boolean | undefined;

  if (filters.status === 'true') {
    enabledStateFilter = true;
  } else if (filters.status === 'false') {
    enabledStateFilter = false;
  }

  const pagination = useOffsetPagination(UsersResource, {
    key: UsersResourceFilterKey(searchFilter, enabledStateFilter),
  });

  const usersLoader = useResource(useUsersTable, UsersResource, pagination.currentPage);
  const notificationService = useService(NotificationService);

  useExecutor({
    executor: usersLoader.resource.onUserCreate,
    handlers: [
      function handleUserCreation() {
        pagination.refresh();
      },
    ],
  });

  const state: State = useObservableRef(
    () => ({
      loading: false,
      state: new TableState(),
      get hasMore() {
        return pagination.hasNextPage;
      },
      get users() {
        if (pagination.currentPage.options.offset === 0) {
          // Suspend the table on the first page so pagination can keep showing the loaded rows.
          void this.usersLoader.data;
        }

        return filters.filterUsers(
          Array.from(
            new Set([
              ...(this.searchFilter ? this.usersLoader.resource.get(UsersResourceFilterKey(this.searchFilter, this.enabledStateFilter)) : []),
              ...usersLoader.resource.get(pagination.allPages),
            ]),
          )
            .filter(isDefined)
            .sort(compareUsersById)
            .sort(compareUsersByNewness),
        );
      },
      update() {
        try {
          pagination.refresh();
          notificationService.logSuccess({ title: 'authentication_administration_tools_refresh_success' });
        } catch (exception: any) {
          notificationService.logException(exception, 'authentication_administration_tools_refresh_fail');
        }
      },
      loadMore() {
        pagination.loadMore();
      },
    }),
    {
      searchFilter: observable.ref,
      enabledStateFilter: observable.ref,
      usersLoader: observable.ref,
      loadableState: observable.ref,
      users: computed<AdminUser[]>({ equals: (first, second) => isArraysEqual(first, second, undefined, true) }),
      update: action.bound,
      loadMore: action.bound,
    },
    { searchFilter, enabledStateFilter, usersLoader, loadableState: usersLoader },
  );

  return state;
}
