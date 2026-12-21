/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useMemo } from 'react';
import { useAtomValue } from '@effect/atom-react';
import { Effect, Option } from 'effect';
import { Atom } from 'effect/reactivity';

import { type AdminUser, compareUsersById } from '@cloudbeaver/core-authentication';
import { adminUserPages } from '@cloudbeaver/core-authentication/Effect/state/adminUserPages.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import type { IUserFilters } from './Filters/useUsersTableFilters.js';

const limit = 100;

interface WindowState {
  users: AdminUser[];
  loading: boolean;
  hasMore: boolean;
  retry?: () => void;
  access?: object;
}

const empty: WindowState = { users: [], loading: false, hasMore: false };

export function useUsersTable(filters: IUserFilters): WindowState & { loadMore(): void; refresh(): Promise<boolean> } {
  const session = useEffectSession();
  const userIdMask = filters.search.trim().toLowerCase();
  const enabledState = filters.status === 'all' ? undefined : filters.status === 'true';
  const window = useMemo(() => {
    const count = Atom.make(1);
    const owner = session && adminUserPages(session);
    const input = (offset: number) => ({ userIdMask, enabledState, offset, limit });
    const view = Atom.make((get): WindowState => {
      if (!session?.active || !owner) {
        return empty;
      }

      const access = get(owner.access);

      if (!access || access.denied) {
        return empty;
      }

      const generation = get(owner.generation);
      const requested = get(count);
      const users = new Map<string, AdminUser>();

      for (let index = 0; index < requested; index++) {
        const page = owner.page(input(index * limit), generation);
        const result = get(page);

        if (result._tag !== 'Success' || result.waiting || !access.authorized || !result.value.isCurrent()) {
          const previous = Option.getOrNull(get.self<WindowState>());
          const retained = access.authorized && previous?.access === access ? previous.users : [];
          const failed = result._tag === 'Failure' && !result.waiting;

          return {
            users: users.size ? [...users.values()] : retained,
            access,
            loading: !failed,
            hasMore: false,
            retry: failed ? () => session.registry.refresh(page) : undefined,
          };
        }

        for (const user of result.value.users) {
          users.set(user.userId, user);
        }

        if (result.value.users.length < limit) {
          return { users: [...users.values()], access, loading: false, hasMore: false };
        }
      }

      return { users: [...users.values()], access, loading: false, hasMore: true };
    });

    return {
      view,
      loadMore() {
        if (session?.active && session.registry.get(view).hasMore) {
          session.registry.set(count, session.registry.get(count) + 1);
        }
      },
      async refresh() {
        if (!session?.active || !owner) {
          return false;
        }

        const requested = session.registry.get(count);
        owner.invalidateUsers();
        const generation = session.registry.get(owner.generation);

        for (let index = 0; index < requested; index++) {
          const page = await Effect.runPromise(owner.readPage(input(index * limit)));

          if (!session.active || session.registry.get(owner.generation) !== generation) {
            return false;
          }

          if (page.length < limit) {
            break;
          }
        }

        return true;
      },
    };
  }, [session, userIdMask, enabledState]);

  const state = useAtomValue(window.view);
  const users = filters.filterUsers(state.users).sort(compareUsersById);

  return { users, loading: state.loading, hasMore: state.hasMore, retry: state.retry, loadMore: window.loadMore, refresh: window.refresh };
}
