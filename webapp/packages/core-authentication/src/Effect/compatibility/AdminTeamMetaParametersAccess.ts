/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { CachedMapAllKey, CachedResourceParamKey, type ResourceKey, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { isObjectsEqual } from '@cloudbeaver/core-utils';
import { Effect, Semaphore } from 'effect';
import { Atom } from 'effect/reactivity';
import { createAtom } from 'mobx';

import { type TeamInfo, TeamsResource } from '../../TeamsResource.js';
import { UserInfoResource } from '../../UserInfoResource.js';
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
}

interface TeamEntry {
  readonly transport: NonNullable<Atom.Type<typeof sessionGraphQLTransport>>;
  team: TeamInfo | undefined;
  revision: number;
  snapshot?: TeamSnapshot;
  unconfirmed?: AdminTeamMetaParameterValues;
}

interface TeamMetadataOperation {
  readonly isCurrent: () => boolean;
  readonly assertCurrent: () => void;
  readonly read: () => Promise<Omit<TeamSnapshot, 'revision'>>;
  readonly replace: (values: AdminTeamMetaParameterValues, ownsWrite: () => boolean) => Promise<void>;
}

@injectable(() => [EffectCompatibilityBootstrap, SessionExpireService, UserInfoResource, TeamsResource])
export class AdminTeamMetaParametersAccess {
  private readonly revision = Atom.make(0).pipe(Atom.keepAlive);
  private unsubscribeSession?: () => void;
  private unsubscribeTeamState?: () => void;
  private readonly observation = createAtom(
    'Admin team metadata',
    () => {
      const application = this.effects.applicationIfInitialized;
      this.unsubscribeSession = application?.registry.subscribe(
        application.session,
        result => {
          this.unsubscribeTeamState?.();
          const session = result._tag === 'Success' && result.value.active ? result.value : undefined;
          const notify = () => this.observation.reportChanged();
          const unsubscribeRevision = session?.registry.subscribe(this.revision, notify);
          const unsubscribeTransport = session?.registry.subscribe(sessionGraphQLTransport, notify);
          this.unsubscribeTeamState = () => {
            unsubscribeRevision?.();
            unsubscribeTransport?.();
          };

          notify();
        },
        { immediate: true },
      );
    },
    () => {
      this.unsubscribeSession?.();
      this.unsubscribeTeamState?.();
      this.unsubscribeSession = this.unsubscribeTeamState = undefined;
    },
  );
  private readonly entries = Atom.make(get => {
    const entries = new Map<string, TeamEntry>();
    const isAll = (key: ResourceKey<string>) =>
      this.teamsResource.aliases.isAlias(key, CachedResourceParamKey) || this.teamsResource.aliases.isAlias(key, CachedMapAllKey);

    const exactKeys = (key: ResourceKey<string>) => ResourceKeyUtils.toArray(this.teamsResource.aliases.transformToKey(key));
    const notify = () => get.registry.update(this.revision, revision => revision + 1);

    const invalidate = (keys: Iterable<string>, replacement: boolean) => {
      let changed = false;

      for (const teamId of keys) {
        const entry = entries.get(teamId);

        if (entry) {
          if (replacement) {
            const team = this.teamsResource.get(teamId);

            if (entry.team === team) {
              continue;
            }

            entry.team = team;
          }

          entry.revision++;
          changed = true;
        }
      }

      if (changed) {
        notify();
      }
    };

    const outdate = (key: ResourceKey<string>) => invalidate(isAll(key) ? entries.keys() : exactKeys(key), false);
    const replace = (key: ResourceKeySimple<string>) => invalidate(ResourceKeyUtils.toArray(key), true);
    const remove = (key: ResourceKeySimple<string>) => {
      let changed = false;
      ResourceKeyUtils.forEach(key, teamId => {
        changed = entries.delete(teamId) || changed;
      });

      if (changed) {
        notify();
      }
    };

    const clear = (key: ResourceKey<string>) => {
      if (isAll(key) && !this.teamsResource.isLoaded(key)) {
        outdate(key);
      }
    };

    this.teamsResource.onDataOutdated.addHandler(outdate);
    this.teamsResource.onItemUpdate.addHandler(replace);
    this.teamsResource.onItemDelete.addHandler(remove);
    this.teamsResource.onDataUpdate.addHandler(clear);
    get.addFinalizer(() => {
      this.teamsResource.onDataOutdated.removeHandler(outdate);
      this.teamsResource.onItemUpdate.removeHandler(replace);
      this.teamsResource.onItemDelete.removeHandler(remove);
      this.teamsResource.onDataUpdate.removeHandler(clear);
      entries.clear();
    });

    return entries;
  }).pipe(Atom.keepAlive);
  private readonly lanes = new Map<string, { readonly semaphore: Semaphore.Semaphore; users: number }>();

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly sessionExpireService: SessionExpireService,
    private readonly userInfoResource: UserInfoResource,
    private readonly teamsResource: TeamsResource,
  ) {}

  observe(teamId: string): { readonly loaded: boolean; readonly freshReceipt?: object } {
    this.observation.reportObserved();
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active || this.sessionExpireService.expired) {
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
    const session = this.effects.applicationIfInitialized?.current;
    const transport = session?.active && !this.sessionExpireService.expired ? session.registry.get(sessionGraphQLTransport) : null;

    if (!teamId || !session || !transport) {
      throw new Error('The team metadata address or session is unavailable');
    }

    const admitted = this.userInfoResource.captureSessionAdmission();
    const entries = session.registry.get(this.entries);
    const existing = entries.get(teamId);
    const entry: TeamEntry = existing?.transport === transport ? existing : { transport, revision: 0, team: this.teamsResource.get(teamId) };
    entries.set(teamId, entry);
    const notify = () => session.registry.update(this.revision, revision => revision + 1);

    const lifetimeIsCurrent = () =>
      session.active &&
      !this.sessionExpireService.expired &&
      this.effects.applicationIfInitialized?.current === session &&
      admitted() &&
      session.registry.get(sessionGraphQLTransport) === transport &&
      entries.get(teamId) === entry;

    const isCurrent = () => lifetimeIsCurrent() && ownsOperation();

    const assertCurrent = () => {
      if (!isCurrent()) {
        throw new Error('The team metadata operation was superseded');
      }
    };

    const request = <A, E>(operation: Effect.Effect<A, E, AdminTeamMetaParameters>, enter = assertCurrent) =>
      operation.pipe(
        Effect.provide(AdminTeamMetaParameters.layer),
        Effect.provide(transport.protocolLayer),
        Effect.provideService(GraphQLRequestAdmission, { enter }),
      );

    const loadTeam = async () => {
      assertCurrent();
      const team = await (this.teamsResource.getException(teamId) ? this.teamsResource.refresh(teamId) : this.teamsResource.load(teamId));
      assertCurrent();

      if (team?.teamId !== teamId) {
        throw new Error(`Team ${teamId} not found`);
      }

      return team;
    };

    const read = async (fresh: boolean, assertOwner = assertCurrent) => {
      const team = await loadTeam();
      assertOwner();
      const cached = entry.snapshot;

      if (!fresh && cached && this.isFresh(teamId, entry, cached)) {
        return cached;
      }

      const revision = entry.revision;
      const enter = () => {
        assertOwner();

        if (entry.revision !== revision || this.teamsResource.get(teamId) !== team || this.teamsResource.isOutdated(teamId)) {
          throw new Error('The team metadata read was invalidated');
        }
      };

      const operation = Effect.flatMap(AdminTeamMetaParameters, api => api.read(teamId));
      const values = await Effect.runPromise(session.run(request(operation, enter)));
      enter();
      const snapshot: TeamSnapshot = { team, values, revision, receipt: {} };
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
    return (
      entry.snapshot === snapshot &&
      entry.revision === snapshot.revision &&
      snapshot.team === this.teamsResource.get(teamId) &&
      !this.teamsResource.isOutdated(teamId)
    );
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
