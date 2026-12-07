/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ConnectionInfoResource, readSubjectConnectionGrants } from '@cloudbeaver/core-connections';
import { isGlobalProject, ProjectInfoResource } from '@cloudbeaver/core-projects';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { FormPart, type IFormState } from '@cloudbeaver/core-ui';
import { runInAction } from 'mobx';

import type { ITeamFormState } from '../TeamsAdministrationFormService.js';
import type { IGrantedConnectionsState } from './IGrantedConnectionsState.js';
import { saveSubjectConnectionGrants } from '../../../saveSubjectConnectionGrants.js';

function getInitialState(): IGrantedConnectionsState {
  return {
    grantedSubjects: [],
  };
}

export class GrantedConnectionsFormPart extends FormPart<IGrantedConnectionsState, ITeamFormState> {
  constructor(
    formState: IFormState<ITeamFormState>,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {
    super(formState, getInitialState());

    this.grant = this.grant.bind(this);
    this.revoke = this.revoke.bind(this);
  }

  protected override async loader(): Promise<void> {
    if (this.formState.mode === 'edit' && this.formState.state.teamId) {
      const session = this.effects.application.current;
      const teamId = this.formState.state.teamId;
      const { connectionsToRevoke, connectionsToGrant } = this.getConnectionsUpdates(this.initialState.grantedSubjects, this.state.grantedSubjects);
      const isCurrent = () => session?.active === true && this.formState.mode === 'edit' && this.formState.state.teamId === teamId;
      const grantInfo = await readSubjectConnectionGrants(session, teamId, isCurrent);

      if (!isCurrent()) {
        throw new Error('The original connection grant subject is no longer current');
      }

      const grantedSubjects = grantInfo.map(info => info.connectionId);

      if (connectionsToRevoke.length || connectionsToGrant.length) {
        const revoked = new Set(connectionsToRevoke);

        runInAction(() => {
          this.initialState = { grantedSubjects };
          this.state = { grantedSubjects: [...new Set([...grantedSubjects.filter(id => !revoked.has(id)), ...connectionsToGrant])] };
        });
      } else {
        this.setInitialState({ grantedSubjects });
      }

      return;
    }

    this.setInitialState(getInitialState());
  }

  protected override async saveChanges(): Promise<void> {
    const teamId = this.formState.state.teamId;
    const session = this.effects.application.current;
    const draft = this.state;
    const globalProject = this.projectInfoResource.values.find(isGlobalProject);

    if (!globalProject) {
      throw new Error('The global project does not exist');
    }

    if (!teamId) {
      throw new Error('The team connection grant subject is missing');
    }

    const { connectionsToRevoke, connectionsToGrant } = this.getConnectionsUpdates(this.initialState.grantedSubjects, draft.grantedSubjects);
    const isCurrent = () =>
      session?.active === true &&
      this.state === draft &&
      this.formState.state.teamId === teamId &&
      this.projectInfoResource.values.find(isGlobalProject)?.id === globalProject.id;

    await saveSubjectConnectionGrants({
      connections: this.connectionInfoResource,
      projectId: globalProject.id,
      subjectId: teamId,
      revoke: connectionsToRevoke,
      grant: connectionsToGrant,
      isCurrent,
      readConfirmed: async current => new Set((await readSubjectConnectionGrants(session, teamId, current)).map(row => row.connectionId)),
      acknowledge: (change, ids) =>
        runInAction(() => {
          const grantedSubjects = this.initialState.grantedSubjects;
          this.initialState = {
            grantedSubjects: change === 'revoke' ? grantedSubjects.filter(id => !ids.includes(id)) : [...new Set([...grantedSubjects, ...ids])],
          };
        }),
    });
  }

  grant(subjectIds: string[]) {
    this.state.grantedSubjects.push(...subjectIds);
  }

  revoke(subjectIds: string[]) {
    this.state.grantedSubjects = this.state.grantedSubjects.filter(subject => !subjectIds.includes(subject));
  }

  private getConnectionsUpdates(current: string[], next: string[]): { connectionsToRevoke: string[]; connectionsToGrant: string[] } {
    const connectionsToRevoke = current.filter(connectionId => !next.includes(connectionId));
    const connectionsToGrant = next.filter(connectionId => !current.includes(connectionId));

    return { connectionsToRevoke, connectionsToGrant };
  }
}
