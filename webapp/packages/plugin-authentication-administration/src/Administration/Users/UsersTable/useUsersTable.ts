/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { isCancelledError, useInfiniteQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { type AdminUser, compareUsersByNewness, UsersQueries, UsersResource } from '@cloudbeaver/core-authentication';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { SessionExpireService } from '@cloudbeaver/core-root';

import { DEFAULT_USER_ROLE, DEFAULT_USER_STATUS, type IUserFilters } from './Filters/useUsersTableFilters.js';

interface IUsersTableState {
  users: AdminUser[];
  loading: boolean;
  hasMore: boolean;
  loadMoreFailed: boolean;
  loadMore(): void;
  update(): Promise<void>;
}

export function useUsersTable(filters: IUserFilters): IUsersTableState {
  const usersQueries = useService(UsersQueries);
  const usersResource = useService(UsersResource);
  const notificationService = useService(NotificationService);
  const sessionExpireService = useService(SessionExpireService);
  const query = useInfiniteQuery({
    ...usersQueries.listOptions({
      userIdMask: filters.search,
      enabledState: filters.status === DEFAULT_USER_STATUS ? undefined : filters.status === 'true',
    }),
    enabled: !sessionExpireService.expired,
  });

  const { error, errorUpdatedAt } = query;
  useEffect(() => {
    if (error && !isCancelledError(error)) {
      notificationService.logException(error, 'authentication_administration_tools_refresh_fail');
    }
  }, [error, errorUpdatedAt, notificationService]);

  const pages = sessionExpireService.expired ? undefined : query.data?.pages;
  const rows = new Map<string, AdminUser>();

  for (const page of pages ?? []) {
    for (const user of page.items) {
      if (filters.role === DEFAULT_USER_ROLE || user.authRole === filters.role) {
        rows.set(user.userId, user);
      }
    }
  }

  // Keep the new-user ordering without adding users that the server did not return.
  const pinned = usersResource.getNewUsers().sort(compareUsersByNewness);
  const users = pinned.flatMap(({ userId }) => {
    const user = rows.get(userId);
    rows.delete(userId);

    return user ? [user] : [];
  });

  users.push(...rows.values());

  async function update() {
    if (query.isFetching || query.isPaused || sessionExpireService.expired) {
      return;
    }

    const result = await query.refetch({ cancelRefetch: false });

    if (result.isSuccess && !result.isPaused && !sessionExpireService.expired) {
      notificationService.logSuccess({ title: 'authentication_administration_tools_refresh_success' });
    }
  }

  function loadMore() {
    if (query.hasNextPage && !query.isFetching && !query.isPaused && !sessionExpireService.expired) {
      void query.fetchNextPage({ cancelRefetch: false });
    }
  }

  return {
    users,
    loading: query.isFetching,
    hasMore: query.hasNextPage && !sessionExpireService.expired,
    loadMoreFailed: query.isFetchNextPageError,
    loadMore,
    update,
  };
}
