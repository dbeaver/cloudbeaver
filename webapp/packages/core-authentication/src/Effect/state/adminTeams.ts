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
import type { AdminTeamInfoFragment } from '@cloudbeaver/core-sdk';
import { type Context, Effect, Semaphore } from 'effect';
import { Atom } from 'effect/reactivity';

import { toInventoryTeam } from '../compatibility/toInventoryRows.js';
import { AdminTeams, TeamUnavailable } from '../domain/AdminTeams.js';
import { subjectInventoryServices } from '../composition/subjectInventoryServices.js';

type Team = AdminTeamInfoFragment;
type ReadTeams = (enter: () => void) => Effect.Effect<readonly Team[], unknown>;
const owners = new WeakMap<EffectSession, ReturnType<typeof createTeams>>();

export function adminTeams(session: EffectSession): ReturnType<typeof createTeams> {
  let owner = owners.get(session);

  if (!owner) {
    owner = createTeams(session);
    owners.set(session, owner);
  }

  return owner;
}

export function createTeamInventory(
  session: EffectSession,
  admission: Atom.Atom<(() => boolean) | null>,
  fetch: ReadTeams,
): ReturnType<typeof makeTeamInventory> {
  return makeTeamInventory(session, admission, fetch);
}

function makeTeamInventory(session: EffectSession, admission: Atom.Atom<(() => boolean) | null>, fetch: ReadTeams) {
  const { registry } = session;
  const revision = Atom.make(0).pipe(Atom.keepAlive);
  const query = Atom.make(get => {
    const allowed = get(admission);
    const version = get(revision);

    if (!session.active || get.registry !== registry || !allowed) {
      return Effect.succeed(undefined);
    }

    const isCurrent = () => session.active && registry.get(admission) === allowed && registry.get(revision) === version && allowed();
    const enter = () => {
      if (!isCurrent()) {
        throw new TeamUnavailable({ reason: 'Superseded' });
      }
    };

    return session.run(
      Effect.gen(function* readTeams() {
        const teams = yield* fetch(enter);
        yield* Effect.try(enter);

        return { teams, byId: new Map(teams.map(team => [team.teamId, team])), isCurrent };
      }),
    );
  }).pipe(Atom.setIdleTTL('5 minutes'));

  const invalidate = () => {
    if (session.active) {
      registry.update(revision, current => current + 1);
    }
  };

  const read = session.run(
    Effect.gen(function* acceptedTeams() {
      const result = yield* Atom.getResult(query, { suspendOnWaiting: true });

      if (!result?.isCurrent()) {
        return yield* new TeamUnavailable({ reason: 'Access' });
      }

      return result;
    }),
  );

  const peek = () => {
    const result = session.active && registry.get(query);
    return result && result._tag === 'Success' && !result.waiting && result.value?.isCurrent() ? result.value : undefined;
  };

  return { query, revision, invalidate, read, peek };
}

function createTeams(session: EffectSession) {
  const { registry } = session;
  const gate = Atom.make(get => {
    const state = get(serverSessionState);

    if (!state) {
      return false;
    }

    const snapshot = get(state.permissions.snapshot);

    return !snapshot.synchronizationRequired && (snapshot.outdated || snapshot.grants.includes(EAdminPermission.admin));
  });

  const admission = Atom.make(get => {
    const state = get(serverSessionState);
    const transport = get(sessionGraphQLTransport);

    if (!state || !transport || !get(gate)) {
      return null;
    }

    const revision = get(state.revision);
    const permissions = get(state.permissions.revision);

    return () => {
      if (
        !session.active ||
        registry.get(serverSessionState) !== state ||
        registry.get(sessionGraphQLTransport) !== transport ||
        registry.get(state.revision) !== revision ||
        registry.get(state.permissions.revision) !== permissions
      ) {
        return false;
      }

      const snapshot = registry.get(state.permissions.snapshot);

      return !snapshot.outdated && !snapshot.synchronizationRequired && snapshot.grants.includes(EAdminPermission.admin);
    };
  }).pipe(Atom.keepAlive);

  function run<A, E>(operation: (api: Context.Service.Shape<typeof AdminTeams>) => Effect.Effect<A, E>, guard?: () => void) {
    return session.run(
      Effect.gen(function* admittedTeamOperation() {
        const allowed = registry.get(admission);
        const state = registry.get(serverSessionState);
        const transport = registry.get(sessionGraphQLTransport);

        const services = registry.get(subjectInventoryServices);

        if (!state || !transport || !allowed || !services) {
          return yield* new TeamUnavailable({ reason: 'Access' });
        }

        const enter = () => {
          if (!allowed() || registry.get(admission) !== allowed) {
            throw new TeamUnavailable({ reason: 'Superseded' });
          }

          guard?.();
        };

        yield* state.permissions.readSnapshot;
        yield* Effect.try(enter);
        const result = yield* Effect.flatMap(AdminTeams, operation).pipe(
          Effect.provideContext(services),
          Effect.provideService(GraphQLRequestAdmission, { enter }),
        );

        yield* Effect.try(enter);

        return result;
      }),
    );
  }

  const inventory = createTeamInventory(session, admission, enter =>
    Effect.map(
      run(api => api.list(), enter),
      rows => rows.map(toInventoryTeam),
    ),
  );

  const writes = Semaphore.makeUnsafe(1);
  const created = Atom.make<ReadonlyMap<string, number>>(new Map()).pipe(Atom.keepAlive);
  const identities = new Map<string, object>();
  const identity = (id: string) => {
    const current = identities.get(id) ?? {};
    identities.set(id, current);

    return current;
  };

  function acknowledge(id: string, change: 'created' | 'updated' | 'removed') {
    if (change !== 'updated') {
      registry.update(created, previous => {
        const next = new Map(previous);

        if (change === 'created') {
          next.set(id, Date.now());
        } else {
          identities.delete(id);
          next.delete(id);
        }

        return next;
      });
    }

    inventory.invalidate();
  }

  return { ...inventory, run, writes, created, acknowledge, identity, admission };
}
