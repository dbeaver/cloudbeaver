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
  nextOffset: number;
  hasMore: boolean;
  loading: boolean;
  pending: Promise<AdminUser[]> | null;
  readonly users: AdminUser[];
  load(offset: number): Promise<boolean>;
  reload(): Promise<boolean>;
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
      get users() {
        return usersResource.get(resourceKeyList(this.userIds)).filter(isDefined);
      },
      async load(offset: number) {
        const request = usersResource.queryUsers({
          page: { offset, limit: CACHED_RESOURCE_DEFAULT_PAGE_LIMIT },
          filter: {
            userIdMask: this.filters.searchFilter,
            enabledState: this.filters.enabledFilter,
            authRole: this.filters.roleFilter,
            teamId: this.filters.teamId,
            authProviderId: this.filters.authProviderId,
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
            this.userIds = Array.from(new Set([...this.userIds, ...userIds]));
            this.nextOffset = offset + users.length;
            this.hasMore = users.length === CACHED_RESOURCE_DEFAULT_PAGE_LIMIT;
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
      reload() {
        this.userIds = [];
        this.hasMore = false;
        this.nextOffset = 0;

        return this.load(0);
      },
      async update() {
        if (await this.reload()) {
          notificationService.logSuccess({ title: 'authentication_administration_tools_refresh_success' });
        }
      },
      async loadMore() {
        if (this.hasMore && !this.loading) {
          await this.load(this.nextOffset);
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
  useExecutor({ executor: usersResource.onUserUpdate, handlers: [state.reload] });

  useLayoutEffect(() => {
    void state.reload();
    return state.cancel;
  }, [state, filters.searchFilter, filters.enabledFilter, filters.roleFilter, filters.teamId, filters.authProviderId, sort.field, sort.order]);

  return state;
}
