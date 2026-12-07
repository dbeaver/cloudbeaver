/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CachedMapAllKey, CachedResourceParamKey, type ResourceKey, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { EAdminPermission, type SessionExpireService, type SessionPermissionsResource } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { type getUserGrantedTeams, GetUserGrantedTeamsGraphQLGroup } from '@cloudbeaver/core-sdk/effect/authentication';
import { Cause, Effect, Exit } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

import type { AdminUser, UsersResource } from '../../UsersResource.js';

export type AdminUserGrantedTeams = getUserGrantedTeams.Result['user']['grantedTeamsInfo'];

type Entry = { readonly transport: GraphQLTransport['Service'] } & (
  | { readonly kind: 'pending'; readonly promise: Promise<void>; readonly controller: AbortController; owner?: AdminUser; refreshingOwner?: boolean }
  | { readonly kind: 'ready'; readonly owner: AdminUser; readonly grants: AdminUserGrantedTeams }
  | { readonly kind: 'failed'; readonly owner?: AdminUser; readonly cause: unknown }
  | { readonly kind: 'unavailable' | 'removed' }
);

const client = GraphQLClient.make(GetUserGrantedTeamsGraphQLGroup);
const entries = Atom.make<ReadonlyMap<string, Entry>>(new Map()).pipe(Atom.keepAlive);
const watches = new WeakMap<EffectSession, Atom.Atom<void>>();

export const adminUserGrantedTeamsSnapshot = Atom.family((userId: string | null) =>
  Atom.make(get => {
    const transport = get(sessionGraphQLTransport);
    const entry = userId === null ? undefined : get(entries).get(userId);

    return { available: transport !== null && userId !== null, entry: entry?.transport === transport ? entry : undefined };
  }),
);

function watchUsers(session: EffectSession, users: UsersResource, permissions: SessionPermissionsResource): void {
  let watch = watches.get(session);

  if (!watch) {
    watch = Atom.make(get => {
      const { registry } = session;
      const update = (key: ResourceKey<string> | undefined, change: (entry: Entry | undefined, userId: string) => Entry | undefined) => {
        if (!session.active) {
          return;
        }

        const previous = registry.get(entries);
        const keys =
          key === undefined || users.aliases.isAlias(key, CachedResourceParamKey) || users.aliases.isAlias(key, CachedMapAllKey)
            ? previous.keys()
            : ResourceKeyUtils.toArray(users.aliases.transformToKey(key));

        let next: Map<string, Entry> | undefined;
        const cancelled: AbortController[] = [];

        for (const userId of keys) {
          const entry = previous.get(userId);
          const updated = change(entry, userId);

          if (updated === entry) {
            continue;
          }

          next ??= new Map(previous);

          if (entry?.kind === 'pending') {
            cancelled.push(entry.controller);
          }

          if (updated) {
            next.set(userId, updated);
          } else {
            next.delete(userId);
          }
        }

        if (next) {
          registry.set(entries, next);
          cancelled.forEach(controller => controller.abort());
        }
      };

      const invalidate = (key: ResourceKey<string>) =>
        update(key, (entry, userId) => {
          if (entry?.kind === 'pending' && entry.refreshingOwner && key === userId) {
            entry.refreshingOwner = false;
            return entry;
          }

          return entry?.kind === 'removed' ? entry : undefined;
        });

      const invalidatePermissions = () => update(undefined, entry => (entry?.kind === 'removed' ? entry : undefined));
      const remove = (key: ResourceKeySimple<string>) => {
        const transport = session.active ? registry.get(sessionGraphQLTransport) : null;

        if (transport) {
          update(key, () => ({ kind: 'removed', transport }));
        }
      };

      const reconcile = (key: ResourceKeySimple<string>) =>
        update(key, (entry, userId) => {
          const owner = users.get(userId);

          if (entry?.kind === 'pending' && !entry.owner) {
            return entry;
          }

          if (entry?.kind === 'ready' || entry?.kind === 'pending' || entry?.kind === 'failed') {
            return entry.owner === owner ? entry : undefined;
          }

          return owner?.userId === userId ? undefined : entry;
        });

      const clear = (key: ResourceKey<string>) => {
        if (users.aliases.isAlias(key, CachedResourceParamKey)) {
          update(undefined, () => undefined);
        }
      };

      users.onDataOutdated.addHandler(invalidate);
      users.onItemDelete.addHandler(remove);
      users.onItemUpdate.addHandler(reconcile);
      users.onDataUpdate.addHandler(clear);
      permissions.onDataOutdated.addHandler(invalidatePermissions);
      get.addFinalizer(() => {
        users.onDataOutdated.removeHandler(invalidate);
        users.onItemDelete.removeHandler(remove);
        users.onItemUpdate.removeHandler(reconcile);
        users.onDataUpdate.removeHandler(clear);
        permissions.onDataOutdated.removeHandler(invalidatePermissions);
      });
    }).pipe(Atom.keepAlive);

    watches.set(session, watch);
  }

  session.registry.get(watch);
}

export function loadAdminUserGrantedTeams(
  session: EffectSession,
  users: UsersResource,
  permissions: SessionPermissionsResource,
  expiry: Pick<SessionExpireService, 'expired'>,
  userId: string,
  retryOf?: Entry,
): Promise<void> {
  if (!userId || !session.active || expiry.expired) {
    return Promise.resolve();
  }

  const { registry } = session;
  const transport = registry.get(sessionGraphQLTransport);

  if (!transport) {
    return Promise.resolve();
  }

  const { entry } = registry.get(adminUserGrantedTeamsSnapshot(userId));

  if (entry?.kind === 'pending') {
    return entry.promise;
  }

  if (retryOf ? entry !== retryOf || entry.kind !== 'failed' : entry !== undefined) {
    return Promise.resolve();
  }

  watchUsers(session, users, permissions);

  const controller = new AbortController();
  const ownsEntry = () => session.active && registry.get(sessionGraphQLTransport) === transport && registry.get(entries).get(userId) === pending;
  const isOwnerCurrent = () => pending.owner === users.get(userId) && !users.isOutdated(userId);
  const isAdmitted = () => permissions.hasSettled(EAdminPermission.admin);
  const assertCurrent = () => {
    if (!ownsEntry() || expiry.expired) {
      throw new Error('The user granted teams request was superseded');
    }
  };

  const enter = () => {
    assertCurrent();

    if (!pending.owner || !isOwnerCurrent() || !isAdmitted()) {
      throw new Error('The user granted teams request was superseded');
    }
  };

  const request = Effect.gen(function* readUserGrantedTeams() {
    yield* Effect.try(assertCurrent);
    const owner = yield* Effect.tryPromise({
      try: async () => {
        if (retryOf && users.getException(userId)) {
          pending.refreshingOwner = true;

          try {
            return await users.refresh(userId);
          } finally {
            pending.refreshingOwner = false;
          }
        }

        return users.load(userId);
      },
      catch: cause => cause,
    });

    yield* Effect.try(assertCurrent);

    if (owner?.userId !== userId || owner !== users.get(userId) || users.isOutdated(userId)) {
      return undefined;
    }

    pending.owner = owner;

    if (!isAdmitted()) {
      yield* Effect.tryPromise({ try: () => permissions.load(), catch: cause => cause });

      if (!isAdmitted()) {
        return undefined;
      }
    }

    yield* Effect.try(enter);
    const { user } = yield* client.pipe(
      Effect.flatMap(api => api.getUserGrantedTeams({ userId })),
      Effect.provideService(GraphQLRequestAdmission, { enter }),
      Effect.provide(transport.protocolLayer),
    );

    return user.grantedTeamsInfo;
  });

  const set = (value?: Entry) =>
    registry.update(entries, previous => {
      const next = new Map(previous);

      if (value) {
        next.set(userId, value);
      } else {
        next.delete(userId);
      }

      return next;
    });

  const promise = Promise.resolve().then(async () => {
    const result = await Effect.runPromiseExit(session.run(request), { signal: controller.signal });

    if (!ownsEntry()) {
      return;
    }

    const owner = pending.owner;

    if (expiry.expired || (owner && !isOwnerCurrent())) {
      set();
    } else if (Exit.isSuccess(result)) {
      if (owner && result.value !== undefined && isAdmitted()) {
        set({ kind: 'ready', transport, owner, grants: result.value });
      } else {
        set({ kind: 'unavailable', transport });
      }
    } else {
      set({ kind: 'failed', transport, owner, cause: Cause.squash(result.cause) });
    }
  });

  const pending: Extract<Entry, { kind: 'pending' }> = { kind: 'pending', transport, controller, promise };
  set(pending);

  return promise;
}
