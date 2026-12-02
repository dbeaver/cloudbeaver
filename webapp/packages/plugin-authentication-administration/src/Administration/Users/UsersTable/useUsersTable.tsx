/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, observable, runInAction } from 'mobx';
import { useEffect } from 'react';

import { type AdminUser, UsersResource } from '@cloudbeaver/core-authentication';
import { useAutoLoad, useExecutor, useObservableRef } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { CACHED_RESOURCE_DEFAULT_PAGE_LIMIT, resourceKeyList } from '@cloudbeaver/core-resource';
import { type ILoadableState, isArraysEqual } from '@cloudbeaver/core-utils';
import { isDefined } from '@dbeaver/js-helpers';

import type { IUserFilters } from './Filters/useUsersTableFilters.js';
import type { IUsersTableSort } from './useUsersTableSort.js';

interface State extends ILoadableState {
  filters: IUserFilters;
  sort: IUsersTableSort;
  userIds: string[];
  nextOffset: number;
  hasMore: boolean;
  loading: boolean;
  pending: Promise<AdminUser[]> | null;
  requestKey: string | null;
  loadedKey: string | null;
  failed: boolean;
  readonly queryKey: string;
  readonly users: AdminUser[];
  isOutdated(): boolean;
  isLoadable(): boolean;
  loadPage(offset: number): Promise<boolean>;
  load(): Promise<void>;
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
      nextOffset: 0,
      hasMore: false,
      loading: false,
      pending: null,
      requestKey: null,
      loadedKey: null,
      failed: false,
      get queryKey() {
        return JSON.stringify([this.filters.searchFilter, this.filters.enabledFilter, this.filters.roleFilter, this.sort.field, this.sort.order]);
      },
      get users() {
        return usersResource.get(resourceKeyList(this.userIds)).filter(isDefined);
      },
      isLoading() {
        return this.loading;
      },
      isLoaded() {
        return this.loadedKey !== null;
      },
      isOutdated() {
        return this.loadedKey !== this.queryKey;
      },
      isError() {
        return this.failed && this.requestKey === this.queryKey;
      },
      isLoadable() {
        return !this.loading || this.requestKey !== this.queryKey;
      },
      async loadPage(offset: number) {
        const queryKey = this.queryKey;
        const request = usersResource.queryUsers({
          page: { offset, limit: CACHED_RESOURCE_DEFAULT_PAGE_LIMIT },
          filter: {
            userIdMask: this.filters.searchFilter,
            enabledState: this.filters.enabledFilter,
            authRoles: this.filters.roleFilter,
          },
          order: { field: this.sort.field, ascending: this.sort.order === 'asc' },
        });

        this.pending = request;
        this.requestKey = queryKey;
        this.failed = false;
        this.loading = true;

        try {
          const users = await request;

          if (this.pending !== request || this.queryKey !== queryKey) {
            return false;
          }

          runInAction(() => {
            const userIds = users.map(user => user.userId);
            usersResource.set(resourceKeyList(userIds), users);
            this.userIds = Array.from(new Set([...this.userIds, ...userIds]));
            this.nextOffset = offset + users.length;
            this.hasMore = users.length === CACHED_RESOURCE_DEFAULT_PAGE_LIMIT;
            this.loadedKey = queryKey;
          });

          return true;
        } catch (exception: any) {
          if (this.pending === request && this.queryKey === queryKey) {
            runInAction(() => {
              this.failed = true;
            });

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
      async load() {
        this.userIds = [];
        this.hasMore = false;
        this.nextOffset = 0;

        await this.loadPage(0);
      },
      reload() {
        return this.load();
      },
      async update() {
        await this.reload();

        if (!this.isError() && !this.isOutdated() && !this.loading) {
          notificationService.logSuccess({ title: 'authentication_administration_tools_refresh_success' });
        }
      },
      async loadMore() {
        if (this.hasMore && !this.loading && !this.isOutdated()) {
          await this.loadPage(this.nextOffset);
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
      nextOffset: observable.ref,
      hasMore: observable.ref,
      loading: observable.ref,
      requestKey: observable.ref,
      loadedKey: observable.ref,
      failed: observable.ref,
      queryKey: computed,
      users: computed<AdminUser[]>({ equals: (first, second) => isArraysEqual(first, second, undefined, true) }),
      load: action.bound,
      loadPage: action.bound,
      reload: action.bound,
      update: action.bound,
      loadMore: action.bound,
      cancel: action.bound,
    },
    { filters, sort },
  );

  useExecutor({ executor: usersResource.onUserCreate, handlers: [state.reload] });
  useExecutor({ executor: usersResource.onDataOutdated, handlers: [state.reload] });
  useExecutor({ executor: usersResource.onItemDelete, handlers: [state.reload] });

  useAutoLoad(useUsersTable, state);
  useEffect(() => state.cancel, [state]);

  return state;
}
