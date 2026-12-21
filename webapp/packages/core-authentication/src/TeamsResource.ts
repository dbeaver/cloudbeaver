/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';

import type { AdminTeamInfoFragment, AdminUserTeamGrantInfo } from '@cloudbeaver/core-sdk';
import type { UndefinedToNull } from '@cloudbeaver/core-utils';
import { Effect } from 'effect';
import { toInventoryTeam } from './Effect/compatibility/toInventoryRows.js';
import { saveTeam, TeamUnavailable } from './Effect/domain/AdminTeams.js';
import { adminTeams } from './Effect/state/adminTeams.js';
import { adminUserDetails } from './Effect/state/adminUserDetails.js';
import { adminUserPages } from './Effect/state/adminUserPages.js';

export type TeamInfo = AdminTeamInfoFragment;
export type UserTeamGrantInfo = UndefinedToNull<AdminUserTeamGrantInfo>;
const createdAt = Symbol('new-team');
type DisplayTeam = TeamInfo & { [createdAt]?: number };

export function withTeamCreationTime(team: TeamInfo, timestamp?: number): DisplayTeam {
  return timestamp === undefined ? team : { ...team, [createdAt]: timestamp };
}

export function compareTeams(a: DisplayTeam, b: DisplayTeam): number {
  return (b[createdAt] ?? 0) - (a[createdAt] ?? 0) || a.teamId.localeCompare(b.teamId);
}

export class TeamsResource {
  constructor(private readonly ownerSession: EffectSession) {}
  private get session() {
    return this.ownerSession.active ? this.ownerSession : undefined;
  }
  private capture() {
    const session = this.session;

    if (!session) {
      throw new TeamUnavailable({ reason: 'Access' });
    }

    const owner = adminTeams(session);
    const captured = session.registry.get(owner.admission);
    const isCurrent = () => this.session === session && !!captured && session.registry.get(owner.admission) === captured;
    const check = () => {
      if (!isCurrent()) {
        throw new TeamUnavailable({ reason: 'Superseded' });
      }
    };

    return { session, owner, check, isCurrent };
  }

  get values(): TeamInfo[] {
    const session = this.session;
    return session ? [...(adminTeams(session).peek()?.teams ?? [])] : [];
  }

  has(teamId: string): boolean {
    const session = this.session;
    return session ? adminTeams(session).peek()?.byId.has(teamId) === true : false;
  }

  async refresh(): Promise<readonly TeamInfo[]> {
    const { owner, check } = this.capture();
    owner.invalidate();
    const snapshot = await Effect.runPromise(owner.read);
    check();

    return snapshot.teams;
  }

  createTeam(team: TeamInfo, onAcknowledged?: (team: TeamInfo) => void): Promise<TeamInfo> {
    return this.save(team, true, onAcknowledged);
  }

  updateTeam(team: TeamInfo): Promise<TeamInfo> {
    return this.save(team, false);
  }

  private save(draft: TeamInfo, create: boolean, onAcknowledged?: (team: TeamInfo) => void): Promise<TeamInfo> {
    const { owner, session, check } = this.capture();
    const { teamId } = draft;
    const identity = owner.identity(teamId);
    const enter = () => {
      check();

      if (owner.identity(teamId) !== identity) {
        throw new TeamUnavailable({ reason: 'Superseded' });
      }
    };

    const start = Effect.gen(function* establishTeam() {
      yield* Effect.try(enter);

      if (create) {
        const team = toInventoryTeam(yield* owner.run(api => api.create(draft), enter));
        owner.acknowledge(team.teamId, 'created');
        yield* Effect.try(() => onAcknowledged?.(team));

        return team;
      }

      owner.invalidate();
      const previous = (yield* owner.read).byId.get(teamId);

      if (!previous) {
        return yield* new TeamUnavailable({ reason: 'Missing' });
      }

      return previous;
    });

    const changed = () => Effect.sync(() => owner.acknowledge(teamId, 'updated'));
    const operation = saveTeam(draft, {
      start,
      update: owner.run(api => api.update(draft), enter).pipe(Effect.map(toInventoryTeam), Effect.tap(changed)),
      assign: owner.run(api => api.permissions(teamId, draft.teamPermissions), enter).pipe(Effect.tap(changed)),
    });

    return Effect.runPromise(session.run(owner.writes.withPermit(operation)));
  }

  async deleteTeam(key: ResourceKeySimple<string>, options?: { force: boolean }): Promise<Map<string, TeamInfo>> {
    return await this.captureTeamDeletion(key, options).execute();
  }

  captureTeamDeletion(
    key: ResourceKeySimple<string>,
    options?: { force: boolean },
  ): { isCurrent(): boolean; execute(): Promise<Map<string, TeamInfo>> } {
    const { owner, session, check, isCurrent } = this.capture();
    const pending = new Map(ResourceKeyUtils.toArray(key).map(id => [id, owner.identity(id)]));
    const force = options?.force ?? false;
    const execute = owner.writes.withPermit(
      Effect.gen(function* deleteTeams() {
        yield* Effect.try(check);

        for (const [id, identity] of pending) {
          yield* owner.run(
            api => api.remove(id, force),
            () => {
              check();

              if (owner.identity(id) !== identity) {
                throw new TeamUnavailable({ reason: 'Superseded' });
              }
            },
          );

          pending.delete(id);
          owner.acknowledge(id, 'removed');
          adminUserDetails(session).invalidate();
          adminUserPages(session).invalidateUsers();
        }

        return new Map((yield* owner.read).byId);
      }),
    );

    return { isCurrent, execute: () => Effect.runPromise(session.run(execute)) };
  }

  async loadGrantedUsers(teamId: string): Promise<UserTeamGrantInfo[]> {
    const { owner, check } = this.capture();
    return (await Effect.runPromise(owner.run(api => api.members(teamId), check))) as UserTeamGrantInfo[];
  }

  async setSubjectPermissions(subjectId: string, permissions: string[]): Promise<void> {
    const { owner, check } = this.capture();
    await Effect.runPromise(owner.writes.withPermit(owner.run(api => api.permissions(subjectId, permissions), check)));
    owner.acknowledge(subjectId, 'updated');
  }

  cleanNewFlags(): void {
    const session = this.session;

    if (session) {
      session.registry.set(adminTeams(session).created, new Map());
    }
  }
}
