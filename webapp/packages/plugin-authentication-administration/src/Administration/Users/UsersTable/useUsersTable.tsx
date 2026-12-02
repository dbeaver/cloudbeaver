/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable } from 'mobx';
import { useEffect } from 'react';

import { type AdminUser, UsersResource, UsersResourceFilterKey } from '@cloudbeaver/core-authentication';
import { TableState, useExecutor, useObservableRef, useOffsetPagination, useResource } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { type ILoadableState, isArraysEqual } from '@cloudbeaver/core-utils';
import { isDefined } from '@dbeaver/js-helpers';

import type { IUserFilters } from './Filters/useUsersTableFilters.js';
import type { IUsersTableSort } from './useUsersTableSort.js';

interface State {
  readonly hasMore: boolean;
  users: AdminUser[];
  loadableState: ILoadableState;
  loadMore(): void;
  update: () => void;
}

export function useUsersTable(filters: IUserFilters, sort: IUsersTableSort) {
  const pagination = useOffsetPagination(UsersResource, {
    key: UsersResourceFilterKey(filters.searchFilter, filters.enabledFilter, sort.field, sort.order === 'asc'),
  });

  const usersLoader = useResource(useUsersTable, UsersResource, pagination.currentPage);
  const notificationService = useService(NotificationService);

  useExecutor({
    executor: usersLoader.resource.onUserCreate,
    handlers: [
      function handleUserCreation() {
        pagination.reset();
      },
    ],
  });

  useExecutor({
    executor: usersLoader.resource.onUserChange,
    handlers: [pagination.reset],
  });

  const state: State = useObservableRef(
    () => ({
      loading: false,
      state: new TableState(),
      get hasMore() {
        return pagination.hasNextPage;
      },
      get users() {
        return filters.filterUsers(this.usersLoader.resource.get(pagination.allPages).filter(isDefined));
      },
      update() {
        try {
          pagination.reset();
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
      usersLoader: observable.ref,
      loadableState: observable.ref,
      users: computed<AdminUser[]>({ equals: (first, second) => isArraysEqual(first, second, undefined, true) }),
      update: action.bound,
      loadMore: action.bound,
    },
    { usersLoader, loadableState: usersLoader },
  );

  const loadNext =
    state.users.length === 0 &&
    state.hasMore &&
    usersLoader.isLoaded() &&
    !usersLoader.isOutdated() &&
    !usersLoader.isLoading() &&
    !usersLoader.isError();

  useEffect(() => {
    // An empty filtered grid has no last row to trigger scroll-based pagination.
    if (loadNext) {
      state.loadMore();
    }
  }, [loadNext, state]);

  return state;
}
