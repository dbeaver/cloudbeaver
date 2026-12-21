/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetAdminUserMetaParametersGraphQLGroup, SaveUserMetaParametersGraphQLGroup } from '@cloudbeaver/core-sdk/effect/authentication';
import { Effect, Semaphore } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

import { adminUserDetails, type AcceptedUser } from './adminUserDetails.js';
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
  readonly identity: object;
  unconfirmed: boolean;
}

type Transport = NonNullable<Atom.Type<typeof sessionGraphQLTransport>>;

interface Snapshot {
  readonly owner: AcceptedUser;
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
const lanes = new Map<string, { readonly semaphore: Semaphore.Semaphore; users: number }>();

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

function invalidate(session: EffectSession, userId: string, reason: 'refresh' | 'outdated'): void {
  const { registry } = session;
  const slot = registry.get(slots).get(userId);
  const before = registry.get(adminUserMetadataSnapshots);
  const snapshot = before.get(userId);

  if (slot && reason === 'outdated') {
    slot.revision++;
  }

  if (snapshot?.fresh) {
    registry.set(adminUserMetadataSnapshots, new Map(before).set(userId, { ...snapshot, fresh: false }));
  }
}

export function getAdminUserMetadataSnapshot(session: EffectSession, userId: string): Snapshot | undefined {
  const { registry } = session;
  const snapshot = registry.get(adminUserMetadataSnapshots).get(userId);

  if (!snapshot || snapshot.slot.transport !== registry.get(sessionGraphQLTransport) || snapshot.slot !== registry.get(slots).get(userId)) {
    return undefined;
  }

  return snapshot.owner.isCurrent() ? snapshot : undefined;
}

export function captureAdminUserMetadata(session: EffectSession, backend: string, isSessionCurrent: () => boolean): AdminUserMetadataOperation {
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

    const details = adminUserDetails(session);
    const identity = details.identity(userId);
    const exactUsers = registry.get(slots);
    let slot = exactUsers.get(userId);

    if (slot?.transport !== transport || slot.identity !== identity) {
      slot = { transport, identity, revision: 0, unconfirmed: false };
      exactUsers.set(userId, slot);
    }

    const entry = slot;
    const { protocolLayer } = entry.transport;
    const ownsUser = () => isCurrent() && exactUsers.get(userId) === entry && details.identity(userId) === identity;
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
          const cached = getAdminUserMetadataSnapshot(session, userId);
          const revision = entry.revision;
          const owner = yield* details.read(userId);
          yield* Effect.try(checkTarget);
          const fresh = cached?.fresh && cached.owner === owner;

          const enter = () => {
            checkTarget();

            if (entry.revision !== revision || !owner.isCurrent()) {
              throw new Error('The user metadata request was superseded');
            }
          };

          acceptCompletion = enter;
          yield* Effect.try(enter);

          if (values === undefined && fresh && !refresh) {
            return cached.value;
          }

          const request = <A, E>(call: (api: Effect.Success<typeof client>) => Effect.Effect<A, E>, dispatch = enter) =>
            Effect.flatMap(client, call).pipe(Effect.provideService(GraphQLRequestAdmission, { enter: dispatch }), Effect.provide(protocolLayer));

          const read = session.run(request(api => api.getAdminUserMetaParameters({ userId }))).pipe(
            Effect.flatMap(({ user: reply }) =>
              Effect.try(() => {
                enter();
                const value = decodeAdminUserMetadata(reply?.metaParameters);
                registry.update(adminUserMetadataSnapshots, previous => new Map(previous).set(userId, { owner, value, slot: entry, fresh: true }));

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
              invalidate(session, userId, 'refresh');
            },
          ).pipe(
            Effect.map(({ setUserMetaParameterValues }) => {
              if (ownsUser() && !setUserMetaParameterValues) {
                entry.unconfirmed = false;
              }

              return setUserMetaParameterValues;
            }),
          );

          yield* saveAdminUserMetadata(
            values,
            entry.unconfirmed,
            fresh ? Effect.succeed(cached.value) : read,
            write,
            read,
            Effect.try(() => {
              enter();
              entry.unconfirmed = false;
            }),
          );

          yield* Effect.try(enter);
          entry.unconfirmed = false;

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
          invalidate(session, userId, 'outdated');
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
