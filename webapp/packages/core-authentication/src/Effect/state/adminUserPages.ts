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
import { Data, Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import { toInventoryUser } from '../compatibility/toInventoryRows.js';
import { listUsers, type UsersPageInput, UsersPageUnavailable } from '../domain/listUsers.js';
import { subjectInventoryServices } from '../composition/subjectInventoryServices.js';

class PageKey extends Data.Class<UsersPageInput & { readonly generation: number }> {}

export const userListGeneration = Atom.make(0).pipe(Atom.keepAlive);
const generation = userListGeneration;
const owners = new WeakMap<EffectSession, ReturnType<typeof createPages>>();

export function adminUserPages(session: EffectSession): ReturnType<typeof createPages> {
  let owner = owners.get(session);

  if (!owner) {
    owner = createPages(session);
    owners.set(session, owner);
  }

  return owner;
}

function createPages(session: EffectSession) {
  const { registry } = session;
  const access = Atom.make(get => {
    const server = get(serverSessionState);

    if (!server || !session.active || get.registry !== registry) {
      return null;
    }

    const permissions = get(server.permissions.snapshot);

    if (permissions.synchronizationRequired) {
      return null;
    }

    return {
      server,
      revision: get(server.revision),
      permissionRevision: get(server.permissions.revision),
      authorized: !permissions.outdated && permissions.grants.includes(EAdminPermission.admin),
      denied: !permissions.outdated && !permissions.grants.includes(EAdminPermission.admin),
    };
  });

  const pages = Atom.family((key: PageKey) =>
    Atom.make(get => {
      const transport = get(sessionGraphQLTransport);
      const server = get(serverSessionState);

      const services = get(subjectInventoryServices);

      if (!transport || !server || !services || !session.active || get.registry !== registry) {
        return Effect.fail(new UsersPageUnavailable({ reason: 'Access' }));
      }

      const revision = get(server.revision);
      const permissionRevision = get(server.permissions.revision);
      const isCurrent = () => {
        if (!session.active || registry.get(generation) !== key.generation || registry.get(sessionGraphQLTransport) !== transport) {
          return false;
        }

        const current = registry.get(access);

        return current?.authorized && current.server === server && current.revision === revision && current.permissionRevision === permissionRevision;
      };

      const enter = () => {
        if (!isCurrent()) {
          throw new UsersPageUnavailable({ reason: 'Superseded' });
        }
      };

      return session.run(
        Effect.gen(function* requestUsers() {
          if (registry.get(generation) !== key.generation) {
            return yield* new UsersPageUnavailable({ reason: 'Superseded' });
          }

          if (registry.get(server.permissions.snapshot).synchronizationRequired) {
            return yield* new UsersPageUnavailable({ reason: 'Access' });
          }

          const grants = yield* server.permissions.readSnapshot;

          if (!grants.includes(EAdminPermission.admin)) {
            return yield* new UsersPageUnavailable({ reason: 'Access' });
          }

          if (!isCurrent()) {
            return yield* new UsersPageUnavailable({ reason: 'Superseded' });
          }

          const users = yield* listUsers(key).pipe(Effect.provideService(GraphQLRequestAdmission, { enter }));

          if (!isCurrent()) {
            return yield* new UsersPageUnavailable({ reason: 'Superseded' });
          }

          return { users: users.map(toInventoryUser), isCurrent };
        }).pipe(Effect.provideContext(services)),
      );
    }).pipe(Atom.setIdleTTL('1 minute')),
  );

  function page(input: UsersPageInput, version: number) {
    return pages(
      new PageKey({
        generation: version,
        userIdMask: input.userIdMask?.trim().toLowerCase() || undefined,
        enabledState: input.enabledState,
        offset: input.offset,
        limit: input.limit,
      }),
    );
  }

  function invalidateUsers() {
    if (session.active) {
      registry.set(generation, registry.get(generation) + 1);
    }
  }

  function readPage(input: UsersPageInput) {
    return session.run(
      Effect.gen(function* readAcceptedPage() {
        const result = yield* Atom.getResult(page(input, registry.get(generation)), { suspendOnWaiting: true });

        if (!result.isCurrent()) {
          return yield* new UsersPageUnavailable({ reason: 'Superseded' });
        }

        return result.users;
      }),
    );
  }

  function refreshPage(input: UsersPageInput) {
    return Effect.suspend(() => {
      invalidateUsers();
      return readPage(input);
    });
  }

  return { access, generation, page, invalidateUsers, readPage, refreshPage };
}
