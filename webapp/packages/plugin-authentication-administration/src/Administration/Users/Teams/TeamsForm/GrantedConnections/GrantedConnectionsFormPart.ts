/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { globalGrantProject, readConnectionGrants, saveConnectionGrants } from '@cloudbeaver/core-connections';
import { Effect } from 'effect';
import type { TeamsAdministrationFormState } from '../TeamsAdministrationFormState.js';
import { FormPart } from '@cloudbeaver/core-ui';
import { runInAction } from 'mobx';

import type { ITeamFormState } from '../TeamsAdministrationFormService.js';
import type { IGrantedConnectionsState } from './IGrantedConnectionsState.js';

function getInitialState(): IGrantedConnectionsState {
  return {
    grantedSubjects: [],
  };
}

export class GrantedConnectionsFormPart extends FormPart<IGrantedConnectionsState, ITeamFormState> {
  constructor(private readonly draft: TeamsAdministrationFormState) {
    super(draft, getInitialState());
    this.grant = this.grant.bind(this);
    this.revoke = this.revoke.bind(this);
  }

  protected override async loader(): Promise<void> {
    if (this.formState.mode === 'edit' && this.formState.state.teamId) {
      const { session } = this.draft;
      const teamId = this.formState.state.teamId;
      const { connectionsToRevoke, connectionsToGrant } = this.getConnectionsUpdates(this.initialState.grantedSubjects, this.state.grantedSubjects);
      const projectId = globalGrantProject(session);

      if (!projectId) {
        throw new Error('The global project does not exist');
      }

      const isCurrent = () => !this.draft.isDisposed && session.active && this.formState.mode === 'edit' && this.formState.state.teamId === teamId;
      const result = await Effect.runPromise(
        readConnectionGrants(session, { kind: 'team', subjectId: teamId, projectId }, [...connectionsToGrant, ...connectionsToRevoke], isCurrent),
      );

      if (!result.isCurrent()) {
        throw new Error('The original connection grant subject is no longer current');
      }

      const grantedSubjects = result.rows.map(info => info.dataSourceId);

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
    const { session } = this.draft;
    const draft = this.state;
    const projectId = globalGrantProject(session);

    if (!projectId) {
      throw new Error('The global project does not exist');
    }

    if (!teamId) {
      throw new Error('The team connection grant subject is missing');
    }

    const { connectionsToRevoke, connectionsToGrant } = this.getConnectionsUpdates(this.initialState.grantedSubjects, draft.grantedSubjects);
    const isCurrent = () =>
      !this.draft.isDisposed &&
      session.active &&
      this.state === draft &&
      this.formState.state.teamId === teamId &&
      globalGrantProject(session) === projectId;

    await Effect.runPromise(
      saveConnectionGrants(
        session,
        { kind: 'team', subjectId: teamId, projectId },
        {
          revoke: connectionsToRevoke,
          grant: connectionsToGrant,
          isCurrent,
          acknowledge: ({ change, ids }) =>
            runInAction(() => {
              const grantedSubjects = this.initialState.grantedSubjects;
              this.initialState = {
                grantedSubjects: change === 'revoke' ? grantedSubjects.filter(id => !ids.includes(id)) : [...new Set([...grantedSubjects, ...ids])],
              };
            }),
        },
      ),
    );
  }

  grant(subjectIds: string[]): void {
    this.state.grantedSubjects.push(...subjectIds);
  }

  revoke(subjectIds: string[]): void {
    this.state.grantedSubjects = this.state.grantedSubjects.filter(subject => !subjectIds.includes(subject));
  }

  private getConnectionsUpdates(current: string[], next: string[]): { connectionsToRevoke: string[]; connectionsToGrant: string[] } {
    const connectionsToRevoke = current.filter(connectionId => !next.includes(connectionId));
    const connectionsToGrant = next.filter(connectionId => !current.includes(connectionId));

    return { connectionsToRevoke, connectionsToGrant };
  }
}
