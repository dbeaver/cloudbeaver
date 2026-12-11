/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { InfiniteData, InfiniteQueryObserverOptions } from '@tanstack/query-core';

export const USERS_LIST_QUERY_KEY = ['admin-users', 'list'] as const;

export type UsersListFilter = {
  readonly userIdMask?: string;
  readonly enabledState?: boolean;
};

export type UsersPageRequest = {
  readonly filter: UsersListFilter;
  readonly offset: number;
  readonly limit: number;
};

export type UsersPage<T> = {
  readonly items: readonly T[];
  readonly nextOffset: number | undefined;
};

type UsersListKey = readonly [...typeof USERS_LIST_QUERY_KEY, number, UsersListFilter & { limit: number }];

export type UsersListOptions<T> = Pick<
  InfiniteQueryObserverOptions<UsersPage<T>, Error, InfiniteData<UsersPage<T>, number>, UsersListKey, number>,
  'queryKey' | 'initialPageParam' | 'staleTime' | 'retry' | 'refetchOnWindowFocus' | 'queryFn' | 'getNextPageParam'
>;

export function usersListOptions<T>(
  loadPage: (request: UsersPageRequest, signal: AbortSignal) => Promise<T[]>,
  filter: UsersListFilter,
  limit: number,
  accessRevision: number,
): UsersListOptions<T> {
  const userIdMask = filter.userIdMask?.trim().toLowerCase() || undefined;
  const enabledState = filter.enabledState;
  const queryKey = [...USERS_LIST_QUERY_KEY, accessRevision, { userIdMask, enabledState, limit }] as const;

  return {
    queryKey,
    initialPageParam: 0,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ pageParam: offset, signal }) => {
      const items = await loadPage({ filter: { userIdMask, enabledState }, offset, limit }, signal);

      // The endpoint returns only rows. A full page may be followed by an empty page.
      return { items, nextOffset: items.length === limit ? offset + limit : undefined };
    },
    getNextPageParam: lastPage => lastPage.nextOffset,
  };
}
