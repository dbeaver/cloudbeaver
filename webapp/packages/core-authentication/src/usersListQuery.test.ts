/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { InfiniteQueryObserver, QueryClient } from '@tanstack/query-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { usersListOptions, type UsersPageRequest } from './usersListQuery.js';

describe('users list query', () => {
  let client: QueryClient;

  beforeEach(() => {
    client = new QueryClient();
  });

  afterEach(() => {
    client.clear();
  });

  it('reuses an imperatively loaded page when a list observer subscribes', async () => {
    const fetch = vi.fn(() => Promise.resolve(['alice']));
    await client.fetchInfiniteQuery(usersListOptions(fetch, { userIdMask: ' Alice ' }, 2, 0));

    const observer = new InfiniteQueryObserver(client, usersListOptions(fetch, { userIdMask: 'alice' }, 2, 0));
    const unsubscribe = observer.subscribe(() => {});

    try {
      expect(observer.getCurrentResult().data?.pages[0]?.items).toEqual(['alice']);
      expect(fetch).toHaveBeenCalledExactlyOnceWith(
        { filter: { userIdMask: 'alice', enabledState: undefined }, offset: 0, limit: 2 },
        expect.any(AbortSignal),
      );
    } finally {
      unsubscribe();
    }
  });

  it('keeps pages in server order and stops after the last page', async () => {
    const fetch = vi.fn(({ offset }: UsersPageRequest) => Promise.resolve(offset === 0 ? ['b', 'a'] : ['c']));
    const options = usersListOptions(fetch, { enabledState: false }, 2, 0);
    await client.fetchInfiniteQuery(options);
    const observer = new InfiniteQueryObserver(client, options);
    const unsubscribe = observer.subscribe(() => {});

    try {
      expect(observer.getCurrentResult().hasNextPage).toBe(true);
      const result = await observer.fetchNextPage();

      expect(fetch.mock.calls.map(([request]) => request)).toEqual([
        { filter: { userIdMask: undefined, enabledState: false }, offset: 0, limit: 2 },
        { filter: { userIdMask: undefined, enabledState: false }, offset: 2, limit: 2 },
      ]);

      expect(result.data?.pages.map(page => page.items)).toEqual([['b', 'a'], ['c']]);
      expect(result.hasNextPage).toBe(false);
    } finally {
      unsubscribe();
    }
  });

  it('cancels the old request and switches to offset zero when filters change', async () => {
    let oldSignal: AbortSignal | undefined;
    const oldPage = Promise.withResolvers<string[]>();
    const fetch = vi.fn(({ filter }: UsersPageRequest, signal: AbortSignal) => {
      if (filter.enabledState) {
        if (filter.userIdMask === 'new') {
          return Promise.resolve(['new']);
        }

        oldSignal = signal;

        return oldPage.promise;
      }

      return Promise.resolve([]);
    });

    const oldOptions = usersListOptions(fetch, { userIdMask: 'old', enabledState: true }, 2, 0);
    const observer = new InfiniteQueryObserver(client, oldOptions);
    const unsubscribe = observer.subscribe(() => {});

    try {
      observer.setOptions(usersListOptions(fetch, { userIdMask: 'new', enabledState: true }, 2, 0));
      expect(oldSignal?.aborted).toBe(true);
      oldPage.resolve(['old']);

      await vi.waitFor(() => expect(observer.getCurrentResult().data?.pages[0]?.items).toEqual(['new']));
      expect(observer.getCurrentResult().data?.pageParams).toEqual([0]);
      expect(client.getQueryData(oldOptions.queryKey)).toBeUndefined();
    } finally {
      oldPage.resolve([]);
      unsubscribe();
    }
  });
});
