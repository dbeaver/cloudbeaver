/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Data, Effect, Layer } from 'effect';
import type { AdminTeamInfoFragment } from '@cloudbeaver/core-sdk';
import { SubjectInventoryApi } from './SubjectInventoryApi.js';

export class TeamUnavailable extends Data.TaggedError('TeamUnavailable')<{
  readonly reason: 'Missing' | 'Access' | 'Superseded' | 'Unconfirmed';
}> {}

export function teamChanges(current: AdminTeamInfoFragment, draft: AdminTeamInfoFragment): { description: boolean; permissions: boolean } {
  const permissions = new Set(current.teamPermissions);
  return {
    description: (current.teamName ?? '') !== (draft.teamName ?? '') || (current.description ?? '') !== (draft.description ?? ''),
    permissions: permissions.size !== new Set(draft.teamPermissions).size || draft.teamPermissions.some(id => !permissions.has(id)),
  };
}

type TeamSave = {
  readonly start: Effect.Effect<AdminTeamInfoFragment, unknown>;
  readonly update: Effect.Effect<AdminTeamInfoFragment, unknown>;
  readonly assign: Effect.Effect<string[], unknown>;
};

export const saveTeam = Effect.fn('saveTeam')(function* persistTeam(draft: AdminTeamInfoFragment, steps: TeamSave) {
  let team = yield* steps.start;

  if (team.teamId !== draft.teamId) {
    return yield* new TeamUnavailable({ reason: 'Superseded' });
  }

  if (teamChanges(team, draft).description) {
    team = yield* steps.update;

    if (team.teamId !== draft.teamId) {
      return yield* new TeamUnavailable({ reason: 'Superseded' });
    }
  }

  if (teamChanges(team, draft).permissions) {
    team = { ...team, teamPermissions: yield* steps.assign };
  }

  return team;
});

export class AdminTeams extends Context.Service<AdminTeams>()('cloudbeaver/AdminTeams', {
  make: Effect.map(SubjectInventoryApi, api => ({
    list: () => Effect.map(api.getTeamsList({}), result => result.teams),
    create: ({ teamId, teamName, description }: AdminTeamInfoFragment) =>
      Effect.map(api.createTeam({ teamId, teamName, description }), result => result.team),
    update: ({ teamId, teamName, description }: AdminTeamInfoFragment) =>
      Effect.map(api.updateTeam({ teamId, teamName, description }), result => result.team),
    remove: (teamId: string, force: boolean) =>
      Effect.flatMap(api.deleteTeam({ teamId, force }), result =>
        result.deleteTeam === true ? Effect.void : Effect.fail(new TeamUnavailable({ reason: 'Unconfirmed' })),
      ),
    permissions: (subjectId: string, permissions: string[]) =>
      Effect.map(api.setSubjectPermissions({ subjectId, permissions }), result => result.permissions.map(item => item.id)),
    members: (teamId: string) =>
      Effect.flatMap(api.getTeamGrantedUsers({ teamId }), result => {
        const team = result.team[0];
        return team
          ? Effect.succeed(team.grantedUsersInfo.map(member => ({ ...member, teamRole: member.teamRole ?? null })))
          : Effect.fail(new TeamUnavailable({ reason: 'Missing' }));
      }),
  })),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
