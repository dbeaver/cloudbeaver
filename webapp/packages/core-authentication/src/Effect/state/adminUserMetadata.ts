/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CachedResourceParamKey, type ResourceKey, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetAdminUserMetaParametersGraphQLGroup, SaveUserMetaParametersGraphQLGroup } from '@cloudbeaver/core-sdk/effect/authentication';
import { Effect, Semaphore } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

import type { AdminUser, UsersResource } from '../../UsersResource.js';
import {
  type AdminUserMetadataValue,
  type AdminUserMetadataValues,
  copyAdminUserMetadataValues,
  decodeAdminUserMetadata,
  saveAdminUserMetadata,
} from '../domain/AdminUserMetadata.js';

interface Slot {
  readonly transport: Transport;
  revision: number;
  readonly removed: boolean;
  unconfirmed: boolean;
}

type Transport = NonNullable<Atom.Type<typeof sessionGraphQLTransport>>;

interface Snapshot {
  readonly user: AdminUser;
  readonly value: AdminUserMetadataValue;
  readonly slot: Slot;
  readonly fresh: boolean;
}

export type AdminUserMetadataOperation = {
  isCurrent(): boolean;
  assertCurrent(): void;
  user(userId: string): AdminUserMetadataTarget;
};

interface AdminUserMetadataTarget {
  readonly userId: string;
  isCurrent(): boolean;
  assertCurrent(): void;
  invalidate(): void;
  load(refresh?: boolean, ownsTarget?: () => boolean): Promise<AdminUserMetadataValue>;
  save(values: AdminUserMetadataValues, ownsTarget?: () => boolean): Promise<void>;
}

const client = GraphQLClient.make(GraphQLGroup.merge(GetAdminUserMetaParametersGraphQLGroup, SaveUserMetaParametersGraphQLGroup));
const slots = Atom.make(() => new Map<string, Slot>()).pipe(Atom.keepAlive);
export const adminUserMetadataSnapshots = Atom.make<ReadonlyMap<string, Snapshot>>(new Map()).pipe(Atom.keepAlive);
const watches = new WeakMap<EffectSession, Atom.Atom<void>>();
const lanes = new Map<string, { readonly semaphore: Semaphore.Semaphore; users: number }>();

function makeSlot(transport: Transport, removed = false): Slot {
  return { transport, revision: 0, removed, unconfirmed: false };
}

async function serialize<A, E>(backend: string, userId: string, work: Effect.Effect<A, E>): Promise<A> {
  const key = JSON.stringify([backend, userId]);
  const lane = lanes.get(key) ?? { semaphore: Semaphore.makeUnsafe(1), users: 0 };
  lanes.set(key, lane);
  lane.users++;

  try {
    return await Effect.runPromise(lane.semaphore.withPermit(work));
  } finally {
    if (--lane.users === 0) {
      lanes.delete(key);
    }
  }
}

function invalidate(session: EffectSession, userIds: Iterable<string>, reason: 'refresh' | 'outdated' | 'removed' | 'clear'): void {
  const { registry } = session;
  const exactUsers = registry.get(slots);
  const before = registry.get(adminUserMetadataSnapshots);
  let after: Map<string, Snapshot> | undefined;

  for (const userId of userIds) {
    const slot = exactUsers.get(userId);

    if (slot && reason === 'removed') {
      slot.unconfirmed = false;
      exactUsers.set(userId, makeSlot(slot.transport, true));
    } else if (slot && reason === 'clear') {
      slot.unconfirmed = false;
      exactUsers.delete(userId);
    } else if (slot && reason === 'outdated') {
      slot.revision++;
    }

    const snapshot = before.get(userId);

    if (snapshot && (snapshot.fresh || reason === 'removed' || reason === 'clear')) {
      after ??= new Map(before);

      if (reason === 'removed' || reason === 'clear') {
        after.delete(userId);
      } else {
        after.set(userId, { ...snapshot, fresh: false });
      }
    }
  }

  if (after) {
    registry.set(adminUserMetadataSnapshots, after);
  }
}

function watchUsers(session: EffectSession, users: UsersResource): void {
  let watch = watches.get(session);

  if (!watch) {
    watch = Atom.make(get => {
      const { registry } = session;
      const exactUsers = registry.get(slots);
      const exactKeys = (key: ResourceKey<string>) =>
        users.aliases.isAlias(key, CachedResourceParamKey) ? exactUsers.keys() : ResourceKeyUtils.toArray(users.aliases.transformToKey(key));

      const outdate = (key: ResourceKey<string>) => {
        if (session.active) {
          invalidate(session, exactKeys(key), 'outdated');
        }
      };

      const deleted = (key: ResourceKey<string>) => {
        if (session.active) {
          invalidate(session, exactKeys(key), 'removed');
        }
      };

      const updated = (key: ResourceKey<string>) => {
        if (!session.active) {
          return;
        }

        const snapshots = registry.get(adminUserMetadataSnapshots);
        const stale: string[] = [];

        for (const userId of exactKeys(key)) {
          const slot = exactUsers.get(userId);

          if (slot?.removed) {
            exactUsers.set(userId, makeSlot(slot.transport));
          }

          const snapshot = snapshots.get(userId);

          if (snapshot && snapshot.user !== users.get(userId)) {
            stale.push(userId);
          }
        }

        invalidate(session, stale, 'refresh');
      };

      const cleared = (key: ResourceKey<string>) => {
        if (session.active && users.aliases.isAlias(key, CachedResourceParamKey) && !users.isLoaded(key)) {
          invalidate(session, exactUsers.keys(), 'clear');
        }
      };

      users.onDataOutdated.addHandler(outdate);
      users.onItemDelete.addHandler(deleted);
      users.onItemUpdate.addHandler(updated);
      users.onDataUpdate.addHandler(cleared);
      get.addFinalizer(() => {
        users.onDataOutdated.removeHandler(outdate);
        users.onItemDelete.removeHandler(deleted);
        users.onItemUpdate.removeHandler(updated);
        users.onDataUpdate.removeHandler(cleared);
      });
    }).pipe(Atom.keepAlive);

    watches.set(session, watch);
  }

  session.registry.get(watch);
}

export function getAdminUserMetadataSnapshot(session: EffectSession, users: UsersResource, userId: string): Snapshot | undefined {
  const { registry } = session;
  const snapshot = registry.get(adminUserMetadataSnapshots).get(userId);

  if (!snapshot || snapshot.slot.transport !== registry.get(sessionGraphQLTransport) || snapshot.slot !== registry.get(slots).get(userId)) {
    return undefined;
  }

  return snapshot.fresh && (snapshot.user !== users.get(userId) || users.isOutdated(userId)) ? { ...snapshot, fresh: false } : snapshot;
}

export function captureAdminUserMetadata(
  session: EffectSession,
  users: UsersResource,
  backend: string,
  isSessionCurrent: () => boolean,
): AdminUserMetadataOperation {
  const { registry } = session;
  const transport = registry.get(sessionGraphQLTransport);
  const isCurrent = () => session.active && isSessionCurrent() && transport !== null && registry.get(sessionGraphQLTransport) === transport;

  function assertCurrent(): void {
    if (!isCurrent()) {
      throw new Error('The user metadata request was superseded');
    }
  }

  function captureUser(userId: string): AdminUserMetadataTarget {
    assertCurrent();

    if (!transport || !userId) {
      throw new Error('An exact user is required for user metadata');
    }

    watchUsers(session, users);
    const exactUsers = registry.get(slots);
    let slot = exactUsers.get(userId);

    if (slot?.transport !== transport) {
      slot = makeSlot(transport);
      exactUsers.set(userId, slot);
    }

    const entry = slot;
    const { protocolLayer } = entry.transport;
    const ownsUser = () => isCurrent() && exactUsers.get(userId) === entry && !entry.removed;
    const assertUser = () => {
      if (!ownsUser()) {
        throw new Error('The user metadata target is no longer available');
      }
    };

    async function run(refresh: boolean, values?: AdminUserMetadataValues, ownsTarget = () => true): Promise<AdminUserMetadataValue> {
      const checkTarget = () => {
        assertUser();

        if (!ownsTarget()) {
          throw new Error('The user metadata request was superseded');
        }
      };

      checkTarget();

      let acceptCompletion = checkTarget;
      const result = await serialize(
        backend,
        userId,
        Effect.gen(function* useExactUserMetadata() {
          yield* Effect.try(checkTarget);
          const cached = getAdminUserMetadataSnapshot(session, users, userId);
          const revision = entry.revision;
          const user = cached?.fresh ? cached.user : yield* session.run(Effect.tryPromise({ try: () => users.load(userId), catch: cause => cause }));
          yield* Effect.try(checkTarget);

          if (user?.userId !== userId) {
            return values === undefined ? undefined : yield* Effect.fail(new Error('The user is not available for a metadata change'));
          }

          const enter = () => {
            checkTarget();

            if (entry.revision !== revision || users.get(userId) !== user || users.isOutdated(userId)) {
              throw new Error('The user metadata request was superseded');
            }
          };

          acceptCompletion = enter;
          yield* Effect.try(enter);

          if (values === undefined && cached?.fresh && !refresh) {
            return cached.value;
          }

          const request = <A, E>(call: (api: Effect.Success<typeof client>) => Effect.Effect<A, E>, dispatch = enter) =>
            Effect.flatMap(client, call).pipe(Effect.provideService(GraphQLRequestAdmission, { enter: dispatch }), Effect.provide(protocolLayer));

          const read = session.run(request(api => api.getAdminUserMetaParameters({ userId }))).pipe(
            Effect.flatMap(({ user: reply }) =>
              Effect.try(() => {
                enter();
                const value = decodeAdminUserMetadata(reply?.metaParameters);
                registry.update(adminUserMetadataSnapshots, previous => new Map(previous).set(userId, { user, value, slot: entry, fresh: true }));

                return value;
              }),
            ),
          );

          if (values === undefined) {
            return yield* read;
          }

          const write = request(
            api => api.saveUserMetaParameters({ userId, parameters: values }),
            () => {
              enter();
              entry.unconfirmed = true;
              invalidate(session, [userId], 'refresh');
            },
          ).pipe(
            Effect.map(({ setUserMetaParameterValues }) => {
              if (ownsUser()) {
                entry.unconfirmed = false;
              }

              return setUserMetaParameterValues;
            }),
          );

          yield* saveAdminUserMetadata(
            values,
            entry.unconfirmed,
            cached?.fresh ? Effect.succeed(cached.value) : read,
            write,
            read,
            Effect.try(() => {
              enter();
              entry.unconfirmed = false;
            }),
          );

          yield* Effect.try(checkTarget);

          return undefined;
        }),
      );

      acceptCompletion();

      return result;
    }

    return {
      userId,
      isCurrent: ownsUser,
      assertCurrent: assertUser,
      invalidate(): void {
        if (ownsUser()) {
          invalidate(session, [userId], 'outdated');
        }
      },
      load: (refresh, ownsTarget) => run(refresh ?? false, undefined, ownsTarget),
      save: async (values, ownsTarget) => {
        await run(false, copyAdminUserMetadataValues(values), ownsTarget);
      },
    };
  }

  return { isCurrent, assertCurrent, user: captureUser };
}
