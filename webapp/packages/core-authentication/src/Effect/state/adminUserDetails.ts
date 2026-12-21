/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EAdminPermission, serverSessionState } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { type AsyncResult, Atom } from 'effect/reactivity';

import { toInventoryUser } from '../compatibility/toInventoryRows.js';
import { AdminUsers } from '../domain/AdminUsers.js';
import { subjectInventoryServices } from '../composition/subjectInventoryServices.js';
import { UsersPageUnavailable } from '../domain/listUsers.js';
import { acceptsUserRead } from '../domain/userReadAdmission.js';

type Version = { readonly identity: object; readonly removed: boolean };
const initial: Version = { identity: {}, removed: false };
export const userVersions = Atom.make<ReadonlyMap<string, Version>>(new Map()).pipe(Atom.keepAlive);
export const userEpoch = Atom.make(0).pipe(Atom.keepAlive);
const version = Atom.family((id: string) => Atom.make(get => get(userVersions).get(id) ?? initial));
const owners = new WeakMap<EffectSession, ReturnType<typeof createDetails>>();

export function adminUserDetails(session: EffectSession): ReturnType<typeof createDetails> {
  let owner = owners.get(session);

  if (!owner) {
    owner = createDetails(session);
    owners.set(session, owner);
  }

  return owner;
}

function createDetails(session: EffectSession) {
  const { registry } = session;
  const access = Atom.make(get => {
    const server = get(serverSessionState);

    if (!server || !session.active || get.registry !== registry) {
      return null;
    }

    const permissions = get(server.permissions.snapshot);

    if (permissions.synchronizationRequired || (!permissions.outdated && !permissions.grants.includes(EAdminPermission.admin))) {
      return null;
    }

    return server;
  });

  const query = Atom.family((id: string) =>
    Atom.make(get => {
      const server = get(access);
      const transport = get(sessionGraphQLTransport);
      const captured = get(version(id));
      const epoch = get(userEpoch);

      const services = get(subjectInventoryServices);

      if (!id || !server || !transport || !services || captured.removed || !session.active) {
        return Effect.succeed(undefined);
      }

      const authority = { sessionRevision: get(server.revision), permissionRevision: get(server.permissions.revision) };
      const isCurrent = () => {
        if (
          !session.active ||
          registry.get(userEpoch) !== epoch ||
          registry.get(version(id)) !== captured ||
          registry.get(access) !== server ||
          registry.get(sessionGraphQLTransport) !== transport
        ) {
          return false;
        }

        const permissions = registry.get(server.permissions.snapshot);

        return acceptsUserRead(authority, {
          sessionRevision: registry.get(server.revision),
          permissionRevision: registry.get(server.permissions.revision),
          outdated: permissions.outdated,
          synchronizationRequired: permissions.synchronizationRequired,
          administrator: permissions.grants.includes(EAdminPermission.admin),
        });
      };

      const enter = () => {
        if (!isCurrent()) {
          throw new UsersPageUnavailable({ reason: 'Superseded' });
        }
      };

      return session.run(
        Effect.gen(function* readUserDetail() {
          const grants = yield* server.permissions.readSnapshot;

          if (!grants.includes(EAdminPermission.admin)) {
            return undefined;
          }

          yield* Effect.try(enter);
          const user = yield* Effect.flatMap(AdminUsers, users => users.read(id)).pipe(
            Effect.provideContext(services),
            Effect.provideService(GraphQLRequestAdmission, { enter }),
          );

          yield* Effect.try(enter);

          return { user: toInventoryUser(user), isCurrent, enter, transport };
        }),
      );
    }).pipe(Atom.setIdleTTL('5 minutes')),
  );

  function invalidate(id?: string, change: 'outdated' | 'created' | 'removed' = 'outdated') {
    if (!session.active) {
      return;
    }

    if (id === undefined) {
      registry.update(userEpoch, epoch => epoch + 1);
      return;
    }

    const previous = registry.get(version(id));
    const next = change === 'outdated' ? { ...previous } : { identity: {}, removed: change === 'removed' };
    registry.update(userVersions, versions => new Map(versions).set(id, next));
  }

  function read(id: string) {
    return session.run(
      Effect.gen(function* acceptedDetail() {
        const detail = yield* Atom.getResult(query(id), { suspendOnWaiting: true });

        if (!detail?.isCurrent()) {
          return yield* new UsersPageUnavailable({ reason: 'Access' });
        }

        return detail;
      }),
    );
  }

  function peek(id: string) {
    const result = session.active && registry.get(query(id));
    return result && result._tag === 'Success' && !result.waiting && result.value?.isCurrent() ? result.value.user : undefined;
  }

  return { session, query, read, peek, invalidate, identity: (id: string) => registry.get(version(id)).identity };
}

export type AdminUserDetailOwner = ReturnType<typeof adminUserDetails>;
export type AcceptedUser = Effect.Success<ReturnType<AdminUserDetailOwner['read']>>;

type Selection<A> = (userId: string) => Atom.Atom<AsyncResult.AsyncResult<{ readonly owner: AcceptedUser; readonly value: A } | undefined, unknown>>;

export function userSelection<A, E>(
  select: (userId: string, owner: AcceptedUser) => Effect.Effect<A, E>,
): (owner: AdminUserDetailOwner) => Selection<A> {
  return Atom.family((details: AdminUserDetailOwner) =>
    Atom.family((userId: string) =>
      Atom.make(get => {
        const read = get.result(details.query(userId), { suspendOnWaiting: true });
        return details.session.run(
          Effect.gen(function* readSelection() {
            const owner = yield* read;

            if (!owner) {
              return undefined;
            }

            yield* Effect.try(owner.enter);
            const value = yield* select(userId, owner);
            yield* Effect.try(owner.enter);

            return { owner, value };
          }),
        );
      }),
    ),
  );
}
