/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { TeamRoleAssignments, TeamsResource, UsersResource } from '@cloudbeaver/core-authentication';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { FormPart, formStatusContext, type IFormState } from '@cloudbeaver/core-ui';
import { runInAction } from 'mobx';

import type { ITeamFormState } from '../TeamsAdministrationFormService.js';
import type { IGrantedUsersState } from './IGrantedUsersState.js';

function getInitialState(): IGrantedUsersState {
  return {
    grantedUsers: [],
  };
}

export class GrantedUsersFormPart extends FormPart<IGrantedUsersState, ITeamFormState> {
  constructor(
    formState: IFormState<ITeamFormState>,
    private readonly teamsResource: TeamsResource,
    private readonly usersResource: UsersResource,
    private readonly teamRoleAssignments: TeamRoleAssignments,
  ) {
    super(formState, getInitialState());

    this.grant = this.grant.bind(this);
    this.revoke = this.revoke.bind(this);
    this.assignTeamRole = this.assignTeamRole.bind(this);
  }

  protected override async loader(): Promise<void> {
    if (this.formState.mode === 'edit' && this.formState.state.teamId) {
      const grantedUsers = await this.teamsResource.loadGrantedUsers(this.formState.state.teamId);

      this.setInitialState({
        ...getInitialState(),
        grantedUsers,
      });

      return;
    }

    this.setInitialState(getInitialState());
  }

  protected override async saveChanges(
    data: IFormState<ITeamFormState>,
    contexts: IExecutionContextProvider<IFormState<ITeamFormState>>,
  ): Promise<void> {
    const status = contexts.getContext(formStatusContext);

    const teamId = this.formState.state.teamId;

    if (!teamId) {
      return;
    }

    const assignment = this.teamRoleAssignments.captureAssignment();
    const baseline = this.initialState;
    const assertCurrent = () => {
      assignment.assertCurrent();

      if (this.formState.state.teamId !== teamId || this.initialState !== baseline) {
        throw new Error('The team membership draft was superseded');
      }
    };

    const granted: string[] = [];
    const revoked: string[] = [];
    const desiredUsers = this.state.grantedUsers.map(({ userId, teamRole }) => ({ userId, teamRole }));
    const initialUsers = this.initialState.grantedUsers.map(({ userId, teamRole }) => ({ userId, teamRole }));

    const revokedUsers = initialUsers.filter(user => !desiredUsers.some(grantedUser => grantedUser.userId === user.userId));

    for (const user of revokedUsers) {
      assertCurrent();
      await this.usersResource.revokeTeam(user.userId, teamId, true, assertCurrent);
      assertCurrent();
      runInAction(() => {
        baseline.grantedUsers = baseline.grantedUsers.filter(member => member.userId !== user.userId);
      });

      revoked.push(user.userId);
    }

    for (const user of desiredUsers) {
      const initialUser = initialUsers.find(grantedUser => grantedUser.userId === user.userId);

      if (!initialUser) {
        assertCurrent();
        await this.usersResource.grantTeam(user.userId, teamId, true, assertCurrent);
        assertCurrent();
        runInAction(() => {
          baseline.grantedUsers.push({ userId: user.userId, teamRole: null });
        });

        granted.push(user.userId);
      }

      const initialRole = initialUser?.teamRole ?? null;

      if (user.teamRole !== initialRole) {
        assertCurrent();
        const assigned = await assignment.assign(user.userId, teamId, user.teamRole);
        assertCurrent();

        if (assigned !== true) {
          throw new Error('The team role assignment was not confirmed');
        }

        runInAction(() => {
          const member = baseline.grantedUsers.find(member => member.userId === user.userId);

          if (member) {
            member.teamRole = user.teamRole;
          }
        });
      }
    }

    if (granted.length) {
      status.info(`Added users: "${granted.join(', ')}"`);
    }

    if (revoked.length) {
      status.info(`Deleted users: "${revoked.join(', ')}"`);
    }
  }

  revoke(subjectIds: string[]): void {
    this.state.grantedUsers = this.state.grantedUsers.filter(subject => !subjectIds.includes(subject.userId));
  }

  grant(subjectIds: string[]): void {
    this.state.grantedUsers.push(...subjectIds.map(id => ({ userId: id, teamRole: null })));
  }

  assignTeamRole(subjectId: string, teamRole: string | null): void {
    const user = this.state.grantedUsers.find(user => user.userId === subjectId);

    if (user) {
      user.teamRole = teamRole;
    }
  }
}
