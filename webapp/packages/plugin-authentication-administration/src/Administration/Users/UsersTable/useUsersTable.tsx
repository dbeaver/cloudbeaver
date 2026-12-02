/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable, runInAction } from 'mobx';
import { useLayoutEffect } from 'react';

import { type AdminUser, UsersResource } from '@cloudbeaver/core-authentication';
import { useExecutor, useObservableRef } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { CACHED_RESOURCE_DEFAULT_PAGE_LIMIT, resourceKeyList } from '@cloudbeaver/core-resource';
import { isArraysEqual } from '@cloudbeaver/core-utils';
import { isDefined } from '@dbeaver/js-helpers';

import type { IUserFilters } from './Filters/useUsersTableFilters.js';
import type { IUsersTableSort } from './useUsersTableSort.js';

interface State {
  filters: IUserFilters;
  sort: IUsersTableSort;
  userIds: string[];
  limit: number;
  hasMore: boolean;
  loading: boolean;
  pending: Promise<AdminUser[]> | null;
  readonly users: AdminUser[];
  load(limit: number): Promise<boolean>;
  reload(): Promise<void>;
  update(): Promise<void>;
  loadMore(): Promise<void>;
  cancel(): void;
}

export function useUsersTable(filters: IUserFilters, sort: IUsersTableSort): State {
  const usersResource = useService(UsersResource);
  const notificationService = useService(NotificationService);

  const state = useObservableRef<State>(
    () => ({
      filters,
      sort,
      userIds: [],
      limit: CACHED_RESOURCE_DEFAULT_PAGE_LIMIT,
      hasMore: false,
      loading: false,
      pending: null,
      get users() {
        return this.filters.filterUsers(usersResource.get(resourceKeyList(this.userIds)).filter(isDefined));
      },
      async load(limit: number) {
        const request = usersResource.queryUsers({
          page: { offset: 0, limit },
          filter: {
            userIdMask: this.filters.searchFilter,
            enabledState: this.filters.enabledFilter,
            authRole: this.filters.roleFilter,
          },
          order: { field: this.sort.field, ascending: this.sort.order === 'asc' },
        });

        this.pending = request;
        this.loading = true;

        try {
          const users = await request;

          if (this.pending !== request) {
            return false;
          }

          runInAction(() => {
            const userIds = users.map(user => user.userId);
            usersResource.set(resourceKeyList(userIds), users);
            this.userIds = userIds;
            this.limit = limit;
            this.hasMore = users.length === limit;
          });

          return true;
        } catch (exception: any) {
          if (this.pending === request) {
            notificationService.logException(exception, 'authentication_administration_tools_refresh_fail');
          }

          return false;
        } finally {
          if (this.pending === request) {
            runInAction(() => {
              this.loading = false;
              this.pending = null;
            });
          }
        }
      },
      async reload() {
        this.userIds = [];
        this.hasMore = false;
        this.limit = CACHED_RESOURCE_DEFAULT_PAGE_LIMIT;
        await this.load(this.limit);
      },
      async update() {
        this.userIds = [];

        if (await this.load(this.limit)) {
          notificationService.logSuccess({ title: 'authentication_administration_tools_refresh_success' });
        }
      },
      async loadMore() {
        if (this.hasMore && !this.loading) {
          await this.load(this.limit + CACHED_RESOURCE_DEFAULT_PAGE_LIMIT);
        }
      },
      cancel() {
        this.pending = null;
        this.loading = false;
      },
    }),
    {
      filters: observable.ref,
      sort: observable.ref,
      userIds: observable.ref,
      limit: observable.ref,
      hasMore: observable.ref,
      loading: observable.ref,
      users: computed<AdminUser[]>({ equals: (first, second) => isArraysEqual(first, second, undefined, true) }),
      load: action.bound,
      reload: action.bound,
      update: action.bound,
      loadMore: action.bound,
      cancel: action.bound,
    },
    { filters, sort },
  );

  useExecutor({ executor: usersResource.onUserCreate, handlers: [state.reload] });
  useExecutor({ executor: usersResource.onUserChange, handlers: [state.reload] });

  useLayoutEffect(() => {
    void state.reload();
    return state.cancel;
  }, [state, filters.searchFilter, filters.enabledFilter, filters.roleFilter, sort.field, sort.order]);

  return state;
}
