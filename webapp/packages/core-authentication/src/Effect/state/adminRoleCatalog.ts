/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EAdminPermission } from '@cloudbeaver/core-root';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverSessionState } from '@cloudbeaver/core-root/Effect/state/serverSessionState.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Cause, Effect, Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import { AdminRoles, type RoleCatalogKind } from '../domain/AdminRoles.js';

const binding = Atom.make(get => {
  const transport = get(sessionGraphQLTransport);
  const server = get(serverSessionState);

  return transport && server ? { transport, server, revision: get(server.revision), permissionRevision: get(server.permissions.revision) } : null;
}).pipe(Atom.keepAlive);

type Binding = NonNullable<Atom.Type<typeof binding>>;
type Result = AsyncResult.AsyncResult<readonly string[], unknown>;
type Record = { readonly binding: Binding; readonly result: Result };
type Flight = { readonly binding: Binding; readonly completion: Promise<readonly string[]> };

const empty: readonly string[] = Object.freeze([]);
const initial: Result = AsyncResult.initial();
const record = Atom.family((_kind: RoleCatalogKind) => Atom.make<Record | null>(null).pipe(Atom.keepAlive));
const flights = new WeakMap<EffectSession, Map<RoleCatalogKind, Flight>>();

export const adminRoleCatalog = Atom.family((kind: RoleCatalogKind) => {
  const source = record(kind);

  return Atom.make(get => {
    const owner = get(binding);
    const accepted = get(source);

    if (!owner) {
      return { roles: empty, needsRead: false, loading: false, result: initial };
    }

    const permissions = get(owner.server.permissions.snapshot);
    const allowed = permissions.grants.includes(EAdminPermission.admin);
    const mayLoad = !permissions.synchronizationRequired && (permissions.outdated || allowed);
    const result = mayLoad && accepted?.binding === owner ? accepted.result : initial;
    const roles =
      !permissions.outdated && !permissions.synchronizationRequired && allowed ? Option.getOrElse(AsyncResult.value(result), () => empty) : empty;

    return { roles, needsRead: mayLoad && result._tag === 'Initial', loading: result.waiting, result };
  });
});

class RoleCatalogSuperseded extends Error {}

export function readAdminRoles(session: EffectSession, kind: RoleCatalogKind, retry = false): Promise<readonly string[]> {
  const { registry } = session;
  const owner = session.active ? registry.get(binding) : null;

  if (!owner) {
    return Promise.reject(new RoleCatalogSuperseded('The role catalog session is unavailable'));
  }

  let reads = flights.get(session);

  if (!reads) {
    reads = new Map();
    flights.set(session, reads);
  }

  const pending = reads.get(kind);

  if (pending?.binding === owner) {
    return pending.completion;
  }

  const source = record(kind);
  const previous = registry.get(source);
  const result = previous?.binding === owner ? previous.result : initial;

  if (result._tag === 'Success') {
    return Promise.resolve(registry.get(adminRoleCatalog(kind)).roles);
  }

  if (result._tag === 'Failure' && !retry) {
    return Promise.reject(Cause.squash(result.cause));
  }

  const isCurrent = () => session.active && registry.get(binding) === owner;
  const assertCurrent = () => {
    if (!isCurrent()) {
      throw new RoleCatalogSuperseded('The role catalog was superseded');
    }
  };

  const completion = Promise.resolve().then(async () => {
    try {
      assertCurrent();
      registry.set(source, { binding: owner, result: AsyncResult.waiting(result) });
      const permissions = owner.server.permissions;
      const snapshot = registry.get(permissions.snapshot);

      if (!snapshot.synchronizationRequired) {
        await Effect.runPromise(session.run(retry && snapshot.result._tag === 'Failure' ? permissions.refreshSnapshot : permissions.readSnapshot));
        assertCurrent();
      }

      const admitted = () => {
        const current = registry.get(permissions.snapshot);
        return !current.synchronizationRequired && !current.outdated && current.grants.includes(EAdminPermission.admin);
      };

      if (!admitted()) {
        registry.set(source, { binding: owner, result: initial });
        return empty;
      }

      const enter = () => {
        assertCurrent();

        if (!admitted()) {
          throw new RoleCatalogSuperseded('The role catalog is no longer admitted');
        }
      };
      const request = Effect.flatMap(AdminRoles, roles => roles.read(kind)).pipe(
        Effect.provide(AdminRoles.layer),
        Effect.provide(owner.transport.protocolLayer),
        Effect.provideService(GraphQLRequestAdmission, { enter }),
      );
      const roles = Object.freeze([...(await Effect.runPromise(session.run(request)))]);
      enter();
      registry.set(source, { binding: owner, result: AsyncResult.success(roles) });

      return roles;
    } catch (error) {
      if (isCurrent()) {
        registry.set(source, {
          binding: owner,
          result: error instanceof RoleCatalogSuperseded ? initial : AsyncResult.failure<readonly string[], unknown>(Cause.fail(error)),
        });
      }

      throw error;
    } finally {
      if (reads.get(kind)?.completion === completion) {
        reads.delete(kind);
      }
    }
  });
  reads.set(kind, { binding: owner, completion });

  return completion;
}
