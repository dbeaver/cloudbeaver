/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ConnectionInfoResource, readSubjectConnectionGrants } from '@cloudbeaver/core-connections';
import { isGlobalProject, type ProjectInfoResource } from '@cloudbeaver/core-projects';
import { type AdminConnectionGrantInfo, AdminSubjectType } from '@cloudbeaver/core-sdk';
import { FormMode, FormPart, type IFormState } from '@cloudbeaver/core-ui';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { isArraysEqual } from '@cloudbeaver/core-utils';
import { runInAction, toJS } from 'mobx';

import type { IUserFormState } from '../AdministrationUserFormService.js';
import type { UserFormInfoPart } from '../Info/UserFormInfoPart.js';
import { saveSubjectConnectionGrants } from '../../saveSubjectConnectionGrants.js';

export class UserFormConnectionAccessPart extends FormPart<AdminConnectionGrantInfo[], IUserFormState> {
  constructor(
    formState: IFormState<IUserFormState>,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly projectInfoResource: ProjectInfoResource,
    private readonly userFormInfoPart: UserFormInfoPart,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {
    super(formState, []);
  }

  override get isChanged(): boolean {
    if (!this.loaded) {
      return false;
    }

    return !isArraysEqual(this.getGrantedConnections(this.state), this.getGrantedConnections(this.initialState));
  }

  has(connectionId: string): boolean {
    return this.state.some(connection => connection.dataSourceId === connectionId);
  }

  add(connectionId: string): void {
    if (this.has(connectionId)) {
      return;
    }

    this.state.push({
      subjectId: '',
      subjectType: AdminSubjectType.User,
      dataSourceId: connectionId,
      connectionId,
    });
  }

  delete(connectionId: string): void {
    const index = this.state.findIndex(connection => connection.dataSourceId === connectionId);

    if (index === -1) {
      return;
    }

    this.state.splice(index, 1);
  }

  protected override async saveChanges() {
    const draft = this.state;
    const session = this.effects.application.current;
    const subjectId = this.userFormInfoPart.state.userId;
    const loadedSubjectId = this.userFormInfoPart.initialState.userId;

    if (this.formState.mode === FormMode.Edit && loadedSubjectId !== subjectId) {
      throw new Error('The original connection grant subject is no longer current');
    }

    const { connectionsToRevoke, connectionsToGrant } = this.getConnectionsDifferences(
      this.getGrantedConnections(this.initialState),
      this.getGrantedConnections(this.state),
    );

    const globalProject = this.projectInfoResource.values.find(isGlobalProject);

    if (!globalProject) {
      throw new Error('The global project does not exist');
    }

    const isCurrent = () =>
      session?.active === true &&
      this.state === draft &&
      this.userFormInfoPart.state.userId === subjectId &&
      this.projectInfoResource.values.find(isGlobalProject)?.id === globalProject.id;

    const additions = toJS(draft).filter(row => connectionsToGrant.includes(row.dataSourceId) && row.subjectType !== AdminSubjectType.Team);

    await saveSubjectConnectionGrants({
      connections: this.connectionInfoResource,
      projectId: globalProject.id,
      subjectId,
      revoke: connectionsToRevoke,
      grant: connectionsToGrant,
      isCurrent,
      readConfirmed: async current =>
        new Set(
          this.getGrantedConnections(
            await this.readGrants(session, subjectId, globalProject.id, [...connectionsToRevoke, ...connectionsToGrant], current),
          ),
        ),
      acknowledge: (change, ids) =>
        runInAction(() => {
          this.initialState =
            change === 'revoke'
              ? this.initialState.filter(row => row.subjectType === AdminSubjectType.Team || !ids.includes(row.dataSourceId))
              : [...this.initialState, ...additions.filter(row => ids.includes(row.dataSourceId)).map(row => ({ ...row, subjectId }))];
        }),
    });
  }

  private getGrantedConnections(state: AdminConnectionGrantInfo[]): string[] {
    return state.filter(connection => connection.subjectType !== AdminSubjectType.Team).map(connection => connection.dataSourceId);
  }

  private async readGrants(
    session: EffectSession | undefined,
    subjectId: string,
    projectId: string | undefined,
    changed: readonly string[],
    current: () => boolean,
  ): Promise<AdminConnectionGrantInfo[]> {
    const summaries = await readSubjectConnectionGrants(session, subjectId, current);

    if (!projectId || !changed.length) {
      return summaries;
    }

    const changedIds = new Set(changed);
    const result: AdminConnectionGrantInfo[] = [];

    for (const row of summaries) {
      if (row.subjectType !== AdminSubjectType.Team || !changedIds.has(row.dataSourceId)) {
        result.push(row);
        continue;
      }

      const exact = await this.connectionInfoResource.loadAccessSubjects({ projectId, connectionId: row.dataSourceId }, current);
      result.push(exact.find(grant => grant.subjectType === AdminSubjectType.User && grant.subjectId === subjectId) ?? row);
    }

    return result;
  }

  private getConnectionsDifferences(current: string[], next: string[]): { connectionsToRevoke: string[]; connectionsToGrant: string[] } {
    const connectionsToRevoke = current.filter(subjectId => !next.includes(subjectId));
    const connectionsToGrant = next.filter(subjectId => !current.includes(subjectId));

    return { connectionsToRevoke, connectionsToGrant };
  }

  protected override async loader() {
    let grantedConnections: AdminConnectionGrantInfo[] = [];

    if (this.formState.mode === FormMode.Edit) {
      const session = this.effects.application.current;
      const userId = this.userFormInfoPart.initialState.userId;
      const projectId = this.projectInfoResource.values.find(isGlobalProject)?.id;
      const { connectionsToRevoke, connectionsToGrant } = this.getConnectionsDifferences(
        this.getGrantedConnections(this.initialState),
        this.getGrantedConnections(this.state),
      );

      const touched = [...connectionsToRevoke, ...connectionsToGrant];
      const isCurrent = () =>
        session?.active === true &&
        this.formState.mode === FormMode.Edit &&
        this.userFormInfoPart.initialState.userId === userId &&
        this.projectInfoResource.values.find(isGlobalProject)?.id === projectId;

      grantedConnections = await this.readGrants(session, userId, projectId, touched, isCurrent);

      if (!isCurrent()) {
        throw new Error('The original connection grant subject is no longer current');
      }

      if (touched.length) {
        const revoked = new Set(connectionsToRevoke);
        const granted = new Set(connectionsToGrant);
        const confirmed = new Set(this.getGrantedConnections(grantedConnections));
        const pending = toJS(this.state).filter(
          row => granted.has(row.dataSourceId) && !confirmed.has(row.dataSourceId) && row.subjectType !== AdminSubjectType.Team,
        );

        const pendingIds = new Set(pending.map(row => row.dataSourceId));

        runInAction(() => {
          this.initialState = grantedConnections;
          this.state = [
            ...toJS(grantedConnections).filter(
              row => !pendingIds.has(row.dataSourceId) && (row.subjectType === AdminSubjectType.Team || !revoked.has(row.dataSourceId)),
            ),
            ...pending,
          ];
        });

        return;
      }
    }

    this.setInitialState(grantedConnections);
  }
}
