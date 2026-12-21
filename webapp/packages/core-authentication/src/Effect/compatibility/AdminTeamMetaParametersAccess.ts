/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { isObjectsEqual } from '@cloudbeaver/core-utils';
import { Effect, Semaphore } from 'effect';
import { Atom } from 'effect/reactivity';

import type { TeamInfo } from '../../TeamsResource.js';
import { adminTeams } from '../state/adminTeams.js';
import {
  AdminTeamMetaParameters,
  AdminTeamMetaParametersUnconfirmed,
  type AdminTeamMetaParameterValues,
  isAdminTeamMetaParametersRejected,
} from '../domain/AdminTeamMetaParameters.js';

interface TeamSnapshot {
  readonly team: TeamInfo;
  readonly values: AdminTeamMetaParameterValues;
  readonly revision: number;
  readonly receipt: object;
  readonly isCurrent: () => boolean;
}

interface TeamEntry {
  readonly transport: NonNullable<Atom.Type<typeof sessionGraphQLTransport>>;
  readonly identity: object;
  revision: number;
  snapshot?: TeamSnapshot;
  unconfirmed?: AdminTeamMetaParameterValues;
}

interface TeamMetadataOperation {
  readonly isCurrent: () => boolean;
  readonly assertCurrent: () => void;
  readonly read: () => Promise<Omit<TeamSnapshot, 'revision' | 'isCurrent'>>;
  readonly replace: (values: AdminTeamMetaParameterValues, ownsWrite: () => boolean) => Promise<void>;
}

export class AdminTeamMetaParametersAccess {
  private readonly revision = Atom.make(0).pipe(Atom.keepAlive);
  readonly changes = Atom.make(get => {
    const inventory = adminTeams(this.session);
    return [get(this.revision), get(sessionGraphQLTransport), get(inventory.revision), get(inventory.admission)] as const;
  });
  private readonly entries = Atom.make(() => new Map<string, TeamEntry>()).pipe(Atom.keepAlive);
  private readonly lanes = new Map<string, { readonly semaphore: Semaphore.Semaphore; users: number }>();

  constructor(
    private readonly session: EffectSession,
    private readonly api: AdminTeamMetaParameters['Service'],
  ) {}

  observe(teamId: string): { readonly loaded: boolean; readonly freshReceipt?: object } {
    const session = this.session;

    if (!session.active) {
      return { loaded: false };
    }

    const entry = session.registry.get(this.entries).get(teamId);
    const snapshot = entry?.snapshot;

    if (!entry || !snapshot || entry.transport !== session.registry.get(sessionGraphQLTransport)) {
      return { loaded: false };
    }

    return { loaded: true, freshReceipt: this.isFresh(teamId, entry, snapshot) ? snapshot.receipt : undefined };
  }

  capture(teamId: string, ownsOperation: () => boolean): TeamMetadataOperation {
    const session = this.session;
    const transport = session.active ? session.registry.get(sessionGraphQLTransport) : null;

    if (!teamId || !session || !transport) {
      throw new Error('The team metadata address or session is unavailable');
    }

    const admission = session.registry.get(adminTeams(session).admission);
    const entries = session.registry.get(this.entries);
    const existing = entries.get(teamId);
    const inventory = adminTeams(session);
    const identity = inventory.identity(teamId);
    const entry: TeamEntry = existing?.transport === transport && existing.identity === identity ? existing : { transport, revision: 0, identity };
    entries.set(teamId, entry);
    const notify = () => session.registry.update(this.revision, revision => revision + 1);

    const lifetimeIsCurrent = () =>
      session.active &&
      admission !== null &&
      session.registry.get(inventory.admission) === admission &&
      session.registry.get(sessionGraphQLTransport) === transport &&
      inventory.identity(teamId) === identity &&
      entries.get(teamId) === entry;

    const isCurrent = () => lifetimeIsCurrent() && ownsOperation();

    const assertCurrent = () => {
      if (!isCurrent()) {
        throw new Error('The team metadata operation was superseded');
      }
    };

    const request = <A, E>(operation: Effect.Effect<A, E, AdminTeamMetaParameters>, enter = assertCurrent) =>
      operation.pipe(Effect.provideService(AdminTeamMetaParameters, this.api), Effect.provideService(GraphQLRequestAdmission, { enter }));

    const loadTeam = async () => {
      assertCurrent();
      const current = session.registry.get(inventory.query);

      if (current._tag === 'Failure' && !current.waiting) {
        inventory.invalidate();
      }

      const directory = await Effect.runPromise(inventory.read);
      const team = directory.byId.get(teamId);
      assertCurrent();

      if (team?.teamId !== teamId) {
        throw new Error(`Team ${teamId} not found`);
      }

      return { team, directory };
    };

    const read = async (fresh: boolean, assertOwner = assertCurrent) => {
      const { team, directory } = await loadTeam();
      assertOwner();
      const cached = entry.snapshot;

      if (!fresh && cached && this.isFresh(teamId, entry, cached)) {
        return cached;
      }

      const revision = entry.revision;
      const enter = () => {
        assertOwner();

        if (entry.revision !== revision || !directory.isCurrent()) {
          throw new Error('The team metadata read was invalidated');
        }
      };

      const operation = Effect.flatMap(AdminTeamMetaParameters, api => api.read(teamId));
      const values = await Effect.runPromise(session.run(request(operation, enter)));
      enter();
      const snapshot: TeamSnapshot = { team, values, revision, receipt: {}, isCurrent: directory.isCurrent };
      entry.snapshot = snapshot;

      if (entry.unconfirmed && isObjectsEqual(values, entry.unconfirmed)) {
        entry.unconfirmed = undefined;
      }

      notify();

      return snapshot;
    };

    return {
      isCurrent,
      assertCurrent,
      read: async () => {
        const snapshot = await this.serial(teamId, () => read(false));
        assertCurrent();

        if (!this.isFresh(teamId, entry, snapshot)) {
          throw new Error('The team metadata read was invalidated');
        }

        return { team: snapshot.team, values: structuredClone(snapshot.values), receipt: snapshot.receipt };
      },
      replace: (values, ownsWrite) => {
        const snapshot = structuredClone(Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)));
        const assertWriteCurrent = () => {
          assertCurrent();

          if (!ownsWrite()) {
            throw new Error('The team metadata draft was superseded');
          }
        };

        return this.serial(teamId, async () => {
          assertWriteCurrent();
          const latest = await read(true, assertWriteCurrent);
          assertWriteCurrent();

          if (!this.isFresh(teamId, entry, latest)) {
            throw new Error('The team metadata read was invalidated');
          }

          if (isObjectsEqual(latest.values, snapshot)) {
            entry.unconfirmed = undefined;
            return;
          }

          if (entry.unconfirmed) {
            entry.unconfirmed = undefined;
            throw new AdminTeamMetaParametersUnconfirmed();
          }

          let dispatched = false;

          try {
            const write = request(
              Effect.flatMap(AdminTeamMetaParameters, api => api.replace(teamId, snapshot)),
              () => {
                assertWriteCurrent();

                if (!this.isFresh(teamId, entry, latest)) {
                  throw new Error('The team metadata read was invalidated');
                }

                dispatched = true;
                entry.revision++;
                notify();
              },
            );

            await Effect.runPromise(session.run(write));
          } catch (error) {
            if (!dispatched || isAdminTeamMetaParametersRejected(error)) {
              throw error;
            }

            if (lifetimeIsCurrent()) {
              entry.unconfirmed = snapshot;
            }

            throw new AdminTeamMetaParametersUnconfirmed({ cause: error });
          }
        });
      },
    };
  }

  private isFresh(teamId: string, entry: TeamEntry, snapshot: TeamSnapshot): boolean {
    return entry.snapshot === snapshot && entry.revision === snapshot.revision && snapshot.team.teamId === teamId && snapshot.isCurrent();
  }

  private async serial<A>(teamId: string, run: () => Promise<A>): Promise<A> {
    const lane = this.lanes.get(teamId) ?? { semaphore: Semaphore.makeUnsafe(1), users: 0 };
    this.lanes.set(teamId, lane);
    lane.users++;

    try {
      return await Effect.runPromise(lane.semaphore.withPermit(Effect.tryPromise({ try: run, catch: error => error })));
    } finally {
      if (--lane.users === 0) {
        this.lanes.delete(teamId);
      }
    }
  }
}
