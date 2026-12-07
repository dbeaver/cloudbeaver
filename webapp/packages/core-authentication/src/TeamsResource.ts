/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import {
  CachedMapAllKey,
  isResourceAlias,
  type ResourceKey,
  resourceKeyList,
  type ResourceKeySimple,
  ResourceKeyUtils,
} from '@cloudbeaver/core-resource';
import { SessionExpireService } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { AdminConnectionGrantInfo, AdminTeamInfoFragment, AdminUserTeamGrantInfo } from '@cloudbeaver/core-sdk';
import { isArraysEqual, type UndefinedToNull } from '@cloudbeaver/core-utils';
import { runInAction } from 'mobx';

import { SubjectInventoryView, type SubjectInventoryTarget } from './Effect/compatibility/SubjectInventoryView.js';
import { toInventoryTeam } from './Effect/compatibility/toInventoryRows.js';

const NEW_TEAM_SYMBOL = Symbol('new-team');

export type TeamInfo = AdminTeamInfoFragment;
export type UserTeamGrantInfo = UndefinedToNull<AdminUserTeamGrantInfo>;

type NewTeam = TeamInfo & { [NEW_TEAM_SYMBOL]: boolean; timestamp: number };
type TeamInventoryRow = TeamInfo & Partial<Pick<NewTeam, typeof NEW_TEAM_SYMBOL | 'timestamp'>>;

@injectable(() => [EffectCompatibilityBootstrap, SessionExpireService])
export class TeamsResource {
  private readonly inventory = new SubjectInventoryView<TeamInventoryRow>('TeamsResource', this.effects, () => this.sessionExpireService.expired, {
    id: team => team.teamId,
    read: (key, target) => this.readRows(key, target),
  });

  readonly aliases = this.inventory.aliases;
  readonly useTracker = this.inventory.useTracker;
  readonly onItemUpdate = this.inventory.onItemUpdate;
  readonly onItemDelete = this.inventory.onItemDelete;
  readonly onDataUpdate = this.inventory.onDataUpdate;
  readonly onDataOutdated = this.inventory.onDataOutdated;
  readonly onDataError = this.inventory.onDataError;
  readonly getName = this.inventory.getName;
  readonly get = this.inventory.get.bind(this.inventory);
  readonly has = this.inventory.has;
  readonly load = this.inventory.load.bind(this.inventory);
  readonly refresh = this.inventory.refresh.bind(this.inventory);
  readonly getException = this.inventory.getException.bind(this.inventory);
  readonly readResourceValue = this.inventory.readResourceValue;
  readonly isEqual = this.inventory.isEqual;
  readonly isIntersect = this.inventory.isIntersect;
  readonly isLoaded = this.inventory.isLoaded;
  readonly isLoading = this.inventory.isLoading;
  readonly isOutdated = this.inventory.isOutdated;
  readonly isLoadable = this.inventory.isLoadable;
  readonly markOutdated = this.inventory.markOutdated;
  readonly clear = this.inventory.clear;

  constructor(
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly sessionExpireService: SessionExpireService,
  ) {}

  get data(): Map<string, TeamInfo> {
    return this.inventory.data;
  }

  get values(): TeamInfo[] {
    return this.inventory.values;
  }

  observeInventory(): () => void {
    return this.inventory.observe();
  }

  async createTeam({ teamId, teamPermissions, teamName, description }: TeamInfo, onAcknowledged?: (team: TeamInfo) => void): Promise<TeamInfo> {
    const target = this.inventory.capture();
    const { team } = await target.run(api =>
      api.createTeam({
        teamId,
        teamName,
        description,
      }),
    );

    this.inventory.acknowledgeMutation(target);
    const newTeam: NewTeam = {
      ...toInventoryTeam(team),
      [NEW_TEAM_SYMBOL]: true,
      timestamp: Date.now(),
    };

    this.inventory.set(target, [newTeam], true);
    target.assertCurrent();

    onAcknowledged?.(this.get(newTeam.teamId)!);
    await this.writePermissions(target, newTeam.teamId, teamPermissions);
    target.assertCurrent();

    return this.get(newTeam.teamId)!;
  }

  async updateTeam({ teamId, teamPermissions, teamName, description }: TeamInfo): Promise<TeamInfo> {
    const target = this.inventory.capture();
    const { team } = await target.run(api =>
      api.updateTeam({
        teamId,
        teamName,
        description,
      }),
    );

    this.inventory.acknowledgeMutation(target);
    this.inventory.set(target, [toInventoryTeam(team)], true);

    await this.writePermissions(target, team.teamId, teamPermissions);
    target.assertCurrent();

    this.markOutdated(team.teamId);

    return this.get(team.teamId)!;
  }

  async deleteTeam(key: ResourceKeySimple<string>, options?: { force: boolean }): Promise<Map<string, TeamInfo>> {
    return await this.captureTeamDeletion(key, options).execute();
  }

  captureTeamDeletion(
    key: ResourceKeySimple<string>,
    options?: { force: boolean },
  ): { isCurrent(): boolean; execute(): Promise<Map<string, TeamInfo>> } {
    const target = this.inventory.capture();
    const teamIds = [...ResourceKeyUtils.toArray(key)];
    const force = options?.force ?? false;

    return {
      isCurrent: target.isCurrent,
      execute: async () => {
        target.assertCurrent();

        for (const teamId of teamIds) {
          await target.run(api => api.deleteTeam({ teamId, force }));
          this.inventory.acknowledgeMutation(target);
          this.inventory.delete(target, teamId);
        }

        target.assertCurrent();

        return this.data;
      },
    };
  }

  async loadGrantedUsers(teamId: string): Promise<UserTeamGrantInfo[]> {
    const { team } = await this.inventory.capture().run(api => api.getTeamGrantedUsers({ teamId }));

    if (!team.length) {
      throw new Error('Team not found');
    }

    return team[0]!.grantedUsersInfo.map(user => ({ ...user, teamRole: user.teamRole ?? null })) as UserTeamGrantInfo[];
  }

  async getSubjectConnectionAccess(subjectId: string): Promise<AdminConnectionGrantInfo[]> {
    const { grantInfo } = await this.inventory.capture().run(api => api.getSubjectConnectionAccess({ subjectId }));
    return grantInfo.map(grant => ({ ...grant })) as AdminConnectionGrantInfo[];
  }

  async setSubjectPermissions(subjectId: string, permissions: string[]): Promise<void> {
    await this.writePermissions(this.inventory.capture(), subjectId, permissions);
  }

  private async writePermissions(target: SubjectInventoryTarget, subjectId: string, permissions: string[]): Promise<void> {
    target.assertCurrent();
    const team = this.get(subjectId);

    if (team && isArraysEqual(team.teamPermissions, permissions)) {
      return;
    }

    const { permissions: newPermissions } = await target.run(api => api.setSubjectPermissions({ subjectId, permissions }));
    this.inventory.acknowledgeMutation(target);

    if (team) {
      this.inventory.patch(target, subjectId, { teamPermissions: newPermissions.map(permission => permission.id) });
    } else {
      // TODO: update permissions for team instead
      await this.inventory.readTarget(target, subjectId);
    }
  }

  private async readRows(originalKey: ResourceKey<string>, target: SubjectInventoryTarget): Promise<void> {
    const all = this.aliases.isAlias(originalKey, CachedMapAllKey);
    const teamsList: TeamInfo[] = [];

    await ResourceKeyUtils.forEachAsync(originalKey, async key => {
      let teamId: string | undefined;

      if (!isResourceAlias(key)) {
        teamId = key;
      }

      const { teams } = await target.run(api => api.getTeamsList({ teamId }));

      teamsList.push(...teams.map(toInventoryTeam));
    });

    target.assertCurrent();
    runInAction(() => {
      if (all) {
        const keys = new Set(teamsList.map(team => team.teamId));
        this.inventory.delete(target, resourceKeyList(this.inventory.keys.filter(teamId => !keys.has(teamId))));
      }

      this.inventory.set(target, teamsList);
    });
  }

  cleanNewFlags(): void {
    this.inventory.patchAll(() => ({ [NEW_TEAM_SYMBOL]: false }));
  }
}

function isNewTeam(team: TeamInfo | NewTeam): team is NewTeam {
  return (team as NewTeam)[NEW_TEAM_SYMBOL];
}

export function compareTeams(a: TeamInfo, b: TeamInfo): number {
  if (isNewTeam(a) && isNewTeam(b)) {
    return b.timestamp - a.timestamp;
  }

  if (isNewTeam(b)) {
    return 1;
  }

  if (isNewTeam(a)) {
    return -1;
  }

  return a.teamId.localeCompare(b.teamId);
}
